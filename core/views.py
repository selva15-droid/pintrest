from django.shortcuts import render, redirect, get_object_or_404
from django.contrib.auth import login, logout, authenticate
from django.contrib.auth.decorators import login_required
from django.contrib.auth.models import User
from django.contrib import messages
from django.db.models import Q
from django.http import JsonResponse
from django.views.decorators.http import require_POST, require_http_methods

from rest_framework import generics, permissions, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework.pagination import PageNumberPagination

from .models import Pin, Like, Save, Comment, Profile, Follow, CATEGORY_CHOICES
from .serializers import (
    PinSerializer, PinCreateSerializer, CommentSerializer,
    UserSerializer, RegisterSerializer
)


# ─── Page Views ──────────────────────────────────────────────────────────────

def home(request):
    categories = CATEGORY_CHOICES
    return render(request, 'core/home.html', {'categories': categories})


def login_view(request):
    if request.user.is_authenticated:
        return redirect('home')
    if request.method == 'POST':
        username = request.POST.get('username')
        password = request.POST.get('password')
        user = authenticate(request, username=username, password=password)
        if user:
            login(request, user)
            next_url = request.GET.get('next', '/')
            return redirect(next_url)
        else:
            messages.error(request, 'Invalid username or password.')
    return render(request, 'core/login.html')


def register_view(request):
    if request.user.is_authenticated:
        return redirect('home')
    if request.method == 'POST':
        username = request.POST.get('username')
        email = request.POST.get('email')
        password = request.POST.get('password')
        password2 = request.POST.get('password2')

        if password != password2:
            messages.error(request, 'Passwords do not match.')
        elif User.objects.filter(username=username).exists():
            messages.error(request, 'Username already taken.')
        else:
            user = User.objects.create_user(username=username, email=email, password=password)
            Profile.objects.create(user=user)
            login(request, user)
            messages.success(request, f'Welcome to PinVault, {username}!')
            return redirect('home')
    return render(request, 'core/register.html')


def logout_view(request):
    logout(request)
    return redirect('login')


@login_required
def upload_view(request):
    categories = CATEGORY_CHOICES
    return render(request, 'core/upload.html', {'categories': categories})


def profile_view(request, username):
    profile_user = get_object_or_404(User, username=username)
    try:
        profile = profile_user.profile
    except Profile.DoesNotExist:
        profile = Profile.objects.create(user=profile_user)

    is_following = False
    if request.user.is_authenticated:
        is_following = Follow.objects.filter(
            follower=request.user, following=profile_user
        ).exists()

    pins = Pin.objects.filter(author=profile_user).order_by('-created_at')
    saved_pins = []
    if request.user == profile_user:
        saved_pins = Pin.objects.filter(saves__user=profile_user).order_by('-saves__created_at')

    return render(request, 'core/profile.html', {
        'profile_user': profile_user,
        'profile': profile,
        'is_following': is_following,
        'pins_count': pins.count(),
        'saved_count': saved_pins.count() if request.user == profile_user else 0,
    })


@login_required
def edit_profile_view(request):
    profile, _ = Profile.objects.get_or_create(user=request.user)
    if request.method == 'POST':
        profile.bio = request.POST.get('bio', '')
        profile.website = request.POST.get('website', '')
        if 'avatar' in request.FILES:
            profile.avatar = request.FILES['avatar']
        request.user.first_name = request.POST.get('first_name', '')
        request.user.last_name = request.POST.get('last_name', '')
        request.user.save()
        profile.save()
        messages.success(request, 'Profile updated successfully.')
        return redirect('profile', username=request.user.username)
    return render(request, 'core/edit_profile.html', {'profile': profile})


def pin_detail_view(request, pk):
    pin = get_object_or_404(Pin, pk=pk)
    related_pins = Pin.objects.filter(category=pin.category).exclude(pk=pk)[:6]
    return render(request, 'core/pin_detail.html', {
        'pin': pin,
        'related_pins': related_pins,
    })


# ─── REST API Views ───────────────────────────────────────────────────────────

class PinPagination(PageNumberPagination):
    page_size = 12
    page_size_query_param = 'page_size'
    max_page_size = 48


class PinListAPIView(generics.ListAPIView):
    serializer_class = PinSerializer
    pagination_class = PinPagination
    permission_classes = [permissions.AllowAny]

    def get_queryset(self):
        queryset = Pin.objects.select_related('author', 'author__profile').prefetch_related(
            'likes', 'saves', 'comments'
        )
        category = self.request.query_params.get('category')
        search = self.request.query_params.get('search')
        user_id = self.request.query_params.get('user')
        saved = self.request.query_params.get('saved')

        if category and category != 'all':
            queryset = queryset.filter(category=category)
        if search:
            queryset = queryset.filter(
                Q(title__icontains=search) |
                Q(description__icontains=search) |
                Q(tags__icontains=search)
            )
        if user_id:
            queryset = queryset.filter(author_id=user_id)
        if saved and self.request.user.is_authenticated:
            queryset = queryset.filter(saves__user=self.request.user)

        return queryset.order_by('-created_at')


class PinCreateAPIView(generics.CreateAPIView):
    serializer_class = PinCreateSerializer
    permission_classes = [permissions.IsAuthenticated]

    def perform_create(self, serializer):
        serializer.save(author=self.request.user)


class PinDetailAPIView(generics.RetrieveUpdateDestroyAPIView):
    queryset = Pin.objects.all()
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]

    def get_serializer_class(self):
        if self.request.method in ['PUT', 'PATCH']:
            return PinCreateSerializer
        return PinSerializer

    def destroy(self, request, *args, **kwargs):
        pin = self.get_object()
        if pin.author != request.user:
            return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)
        return super().destroy(request, *args, **kwargs)


@api_view(['POST'])
@permission_classes([permissions.IsAuthenticated])
def toggle_like(request, pk):
    pin = get_object_or_404(Pin, pk=pk)
    like, created = Like.objects.get_or_create(user=request.user, pin=pin)
    if not created:
        like.delete()
        liked = False
    else:
        liked = True
    return Response({'liked': liked, 'count': pin.likes_count})


@api_view(['POST'])
@permission_classes([permissions.IsAuthenticated])
def toggle_save(request, pk):
    pin = get_object_or_404(Pin, pk=pk)
    save, created = Save.objects.get_or_create(user=request.user, pin=pin)
    if not created:
        save.delete()
        saved = False
    else:
        saved = True
    return Response({'saved': saved, 'count': pin.saves_count})


@api_view(['GET', 'POST'])
@permission_classes([permissions.IsAuthenticatedOrReadOnly])
def comments(request, pk):
    pin = get_object_or_404(Pin, pk=pk)
    if request.method == 'GET':
        comments_qs = pin.comments.select_related('user', 'user__profile')
        serializer = CommentSerializer(comments_qs, many=True, context={'request': request})
        return Response(serializer.data)
    elif request.method == 'POST':
        text = request.data.get('text', '').strip()
        if not text:
            return Response({'error': 'Comment cannot be empty.'}, status=status.HTTP_400_BAD_REQUEST)
        comment = Comment.objects.create(user=request.user, pin=pin, text=text)
        serializer = CommentSerializer(comment, context={'request': request})
        return Response(serializer.data, status=status.HTTP_201_CREATED)


@api_view(['POST'])
@permission_classes([permissions.IsAuthenticated])
def toggle_follow(request, user_id):
    target = get_object_or_404(User, pk=user_id)
    if target == request.user:
        return Response({'error': 'Cannot follow yourself.'}, status=status.HTTP_400_BAD_REQUEST)
    follow, created = Follow.objects.get_or_create(follower=request.user, following=target)
    if not created:
        follow.delete()
        following = False
    else:
        following = True
    return Response({'following': following, 'count': target.followers.count()})


@api_view(['POST'])
@permission_classes([permissions.AllowAny])
def register_api(request):
    serializer = RegisterSerializer(data=request.data)
    if serializer.is_valid():
        user = serializer.save()
        return Response({'message': 'Account created successfully.'}, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def current_user(request):
    serializer = UserSerializer(request.user, context={'request': request})
    return Response(serializer.data)

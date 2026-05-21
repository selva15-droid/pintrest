from django.urls import path
from . import views

urlpatterns = [
    # Page views
    path('', views.home, name='home'),
    path('login/', views.login_view, name='login'),
    path('register/', views.register_view, name='register'),
    path('logout/', views.logout_view, name='logout'),
    path('upload/', views.upload_view, name='upload'),
    path('pin/<int:pk>/', views.pin_detail_view, name='pin_detail'),
    path('profile/<str:username>/', views.profile_view, name='profile'),
    path('profile/<str:username>/edit/', views.edit_profile_view, name='edit_profile'),

    # REST API
    path('api/pins/', views.PinListAPIView.as_view(), name='api_pins'),
    path('api/pins/create/', views.PinCreateAPIView.as_view(), name='api_pin_create'),
    path('api/pins/<int:pk>/', views.PinDetailAPIView.as_view(), name='api_pin_detail'),
    path('api/pins/<int:pk>/like/', views.toggle_like, name='api_like'),
    path('api/pins/<int:pk>/save/', views.toggle_save, name='api_save'),
    path('api/pins/<int:pk>/comments/', views.comments, name='api_comments'),
    path('api/follow/<int:user_id>/', views.toggle_follow, name='api_follow'),
    path('api/auth/register/', views.register_api, name='api_register'),
    path('api/me/', views.current_user, name='api_me'),
]

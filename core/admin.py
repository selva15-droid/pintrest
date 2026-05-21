from django.contrib import admin
from .models import Pin, Like, Save, Comment, Profile, Follow

@admin.register(Pin)
class PinAdmin(admin.ModelAdmin):
    list_display = ['title', 'author', 'category', 'created_at', 'likes_count']
    list_filter = ['category', 'created_at']
    search_fields = ['title', 'description', 'author__username']

@admin.register(Profile)
class ProfileAdmin(admin.ModelAdmin):
    list_display = ['user', 'created_at']

@admin.register(Comment)
class CommentAdmin(admin.ModelAdmin):
    list_display = ['user', 'pin', 'created_at']

admin.site.register(Like)
admin.site.register(Save)
admin.site.register(Follow)

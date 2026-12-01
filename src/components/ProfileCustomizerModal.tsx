import React, { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  GraduationCap,
  Image as ImageIcon,
  Shield,
  Smile,
  Upload,
  X,
} from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import { updateMyCommunityProfile } from '../lib/communityService';
import {
  compressAvatarImageToDataUrl,
  compressCommunityImageToDataUrl,
} from '../lib/coverUtils';
import {
  COMMUNITY_AVATAR_COLORS,
  COMMUNITY_AVATAR_ICONS,
  FIELD_LIMITS,
  STUDY_TRACKS,
  validateCoverImageFile,
} from '../lib/validation';
import type { AvatarType, CommunityProfile } from '../types/library';
import { CommunityAvatar, renderAvatarIconComponent } from './CommunityAvatar';

interface ProfileCustomizerModalProps {
  open: boolean;
  profile: CommunityProfile;
  onClose: () => void;
}

export function ProfileCustomizerModal({
  open,
  profile,
  onClose,
}: ProfileCustomizerModalProps) {
  const { showToast } = useToast();

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username || '');
  const [studyTrack, setStudyTrack] = useState(profile.studyTrack || 'MDCAT Aspirant');
  const [educationInfo, setEducationInfo] = useState(profile.educationInfo || '');
  const [bio, setBio] = useState(profile.bio || '');
  const [avatarType, setAvatarType] = useState<AvatarType>(profile.avatarType || 'icon');
  const [avatarIcon, setAvatarIcon] = useState(profile.avatarIcon || 'stethoscope');
  const [avatarColor, setAvatarColor] = useState(profile.avatarColor || 'emerald');
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState(profile.avatarUrl || '');
  const [coverImageUrl, setCoverImageUrl] = useState(profile.coverImageUrl || '');
  const [allowDirectMessages, setAllowDirectMessages] = useState(
    profile.allowDirectMessages ?? true
  );
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [processingCover, setProcessingCover] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDisplayName(profile.displayName);
    setUsername(profile.username || '');
    setStudyTrack(profile.studyTrack || 'MDCAT Aspirant');
    setEducationInfo(profile.educationInfo || '');
    setBio(profile.bio || '');
    setAvatarType(profile.avatarType || 'icon');
    setAvatarIcon(profile.avatarIcon || 'stethoscope');
    setAvatarColor(profile.avatarColor || 'emerald');
    setPreviewPhotoUrl(profile.avatarUrl || '');
    setCoverImageUrl(profile.coverImageUrl || '');
    setAllowDirectMessages(profile.allowDirectMessages ?? true);
  }, [open, profile]);

  if (!open) return null;

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const err = validateCoverImageFile(file);
    if (err) {
      showToast('Invalid profile picture', 'error', err);
      return;
    }

    setProcessingPhoto(true);
    try {
      const compressed = await compressAvatarImageToDataUrl(file);
      setPreviewPhotoUrl(compressed);
      setAvatarType('photo');
      showToast('Picture ready', 'success', 'Tap Save Profile to apply.');
    } catch (error) {
      showToast(
        'Could not process image',
        'error',
        error instanceof Error ? error.message : undefined
      );
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleCoverSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const err = validateCoverImageFile(file);
    if (err) {
      showToast('Invalid cover banner', 'error', err);
      return;
    }

    setProcessingCover(true);
    try {
      const compressed = await compressCommunityImageToDataUrl(file, 960, 140000);
      setCoverImageUrl(compressed);
      showToast('Cover banner ready', 'success', 'Tap Save Profile to apply.');
    } catch (error) {
      showToast(
        'Could not process cover image',
        'error',
        error instanceof Error ? error.message : undefined
      );
    } finally {
      setProcessingCover(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    if (cleanName.length < 2) {
      showToast('Enter display name', 'error', 'Name must be at least 2 characters.');
      return;
    }

    setSaving(true);
    try {
      await updateMyCommunityProfile({
        uid: profile.uid,
        displayName: cleanName,
        username,
        studyTrack,
        educationInfo,
        bio,
        avatarType: avatarType === 'photo' && previewPhotoUrl ? 'photo' : 'icon',
        avatarIcon,
        avatarColor,
        existingAvatarUrl: previewPhotoUrl,
        coverImageUrl,
        badge: profile.badge,
        allowDirectMessages,
      });
      showToast('Community profile updated', 'success');
      onClose();
    } catch (error) {
      showToast(
        'Update failed',
        'error',
        error instanceof Error ? error.message : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-customizer-title"
    >
      <div className="bg-white rounded-3xl border border-slate-200 max-w-xl w-full max-h-[92vh] overflow-y-auto shadow-xl">
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-xs border-b border-slate-100 px-6 py-4 flex items-center justify-between">
          <div>
            <h2
              id="profile-customizer-title"
              className="font-display text-lg font-bold text-slate-900"
            >
              Customize Student Profile
            </h2>
            <p className="text-xs text-slate-500">
              Cover banner, @username, education details, and avatar sync across the community.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile editor"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-6">
          {/* Instagram-Style Live Preview Card */}
          <div className="rounded-2xl border border-emerald-950/10 bg-[#F6FAF8] overflow-hidden">
            <div className="relative h-24 bg-gradient-to-br from-emerald-950 via-emerald-800 to-amber-700">
              {coverImageUrl && (
                <img
                  src={coverImageUrl}
                  alt="Cover preview"
                  className="w-full h-full object-cover"
                />
              )}
              <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
                <label className="min-h-[30px] inline-flex items-center gap-1 rounded-lg bg-black/65 hover:bg-black/80 px-2.5 text-[11px] font-bold text-white cursor-pointer">
                  <ImageIcon className="w-3 h-3" />
                  {processingCover ? 'Compressing...' : coverImageUrl ? 'Change Cover' : 'Add Cover'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleCoverSelect}
                    className="sr-only"
                    disabled={processingCover}
                  />
                </label>
                {coverImageUrl && (
                  <button
                    type="button"
                    onClick={() => setCoverImageUrl('')}
                    className="min-h-[30px] rounded-lg bg-rose-700/85 hover:bg-rose-700 px-2 text-[11px] font-bold text-white"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            <div className="p-4 flex items-center gap-4">
              <div className="-mt-10 rounded-2xl bg-white p-1 shadow-sm shrink-0">
                <CommunityAvatar
                  name={displayName || 'Student'}
                  avatarType={avatarType}
                  avatarIcon={avatarIcon}
                  avatarColor={avatarColor}
                  avatarUrl={previewPhotoUrl}
                  size="xl"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="font-display text-base font-bold text-slate-900 truncate">
                  {displayName || 'Student'}
                  {username.trim() && (
                    <span className="ml-1.5 text-xs font-mono-tabular font-semibold text-emerald-700">
                      @{username.replace(/^@+/, '').toLowerCase()}
                    </span>
                  )}
                </p>
                <p className="text-xs font-medium text-emerald-800">
                  {studyTrack}
                  {educationInfo.trim() ? ` · ${educationInfo.trim()}` : ''}
                </p>
                <p className="text-xs text-slate-500 line-clamp-2">
                  {bio || 'Add a short study goal or bio for classmates.'}
                </p>
              </div>
            </div>
          </div>

          {/* Mode Toggle: Icon vs Picture */}
          <div className="space-y-3">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
              Avatar Style
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setAvatarType('icon')}
                className={`min-h-[44px] flex items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${
                  avatarType === 'icon'
                    ? 'border-emerald-800 bg-emerald-800 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Smile className="w-4 h-4" aria-hidden="true" />
                Medical Icon
              </button>
              <button
                type="button"
                onClick={() => setAvatarType('photo')}
                className={`min-h-[44px] flex items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition-colors ${
                  avatarType === 'photo'
                    ? 'border-emerald-800 bg-emerald-800 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                Profile Picture
              </button>
            </div>
          </div>

          {avatarType === 'icon' ? (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-slate-700 mb-2">
                  Choose Academic / Medical Icon
                </p>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {COMMUNITY_AVATAR_ICONS.map((item) => {
                    const selected = avatarIcon === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setAvatarIcon(item.id)}
                        title={item.label}
                        className={`min-h-[54px] flex flex-col items-center justify-center gap-1 rounded-xl border p-2 transition-colors ${
                          selected
                            ? 'border-emerald-800 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-700/20'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300'
                        }`}
                      >
                        {renderAvatarIconComponent(item.id, 'w-5 h-5')}
                        <span className="text-[10px] font-medium truncate max-w-full">
                          {item.label.split(' ')[0]}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-700 mb-2">
                  Choose Background Color
                </p>
                <div className="flex flex-wrap gap-2">
                  {COMMUNITY_AVATAR_COLORS.map((c) => {
                    const selected = avatarColor === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setAvatarColor(c.id)}
                        aria-label={`Select ${c.label} color`}
                        className={`min-h-[40px] px-3 rounded-xl flex items-center gap-1.5 text-xs font-semibold transition-transform ${c.bgClass} ${
                          selected ? 'ring-2 ring-offset-2 ring-emerald-800 scale-105' : 'opacity-85 hover:opacity-100'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                        <span>{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-emerald-700/40 bg-emerald-50/40 p-5 text-center space-y-3">
              {previewPhotoUrl ? (
                <div className="flex flex-col items-center gap-3">
                  <img
                    src={previewPhotoUrl}
                    alt="Profile preview"
                    className="w-24 h-24 rounded-2xl object-cover border border-slate-200 shadow-xs"
                  />
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <label className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      {processingPhoto ? 'Optimizing...' : 'Change Photo'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handlePhotoSelect}
                        className="sr-only"
                        disabled={processingPhoto}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewPhotoUrl('');
                        setAvatarType('icon');
                      }}
                      className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Remove Photo
                    </button>
                  </div>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center gap-2 py-4 cursor-pointer">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
                    <ImageIcon className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-semibold text-slate-800">
                    {processingPhoto ? 'Compressing photo...' : 'Tap to upload your profile picture'}
                  </p>
                  <p className="text-xs text-slate-500">
                    JPG, PNG, or WebP · Automatically cropped &amp; optimized for low data
                  </p>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhotoSelect}
                    className="sr-only"
                    disabled={processingPhoto}
                  />
                </label>
              )}
            </div>
          )}

          {/* Profile Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Display Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={FIELD_LIMITS.communityProfile.displayNameMax}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Username Handle (@username)
              </label>
              <input
                type="text"
                maxLength={40}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g., dr.hamza_mdcat"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Academic Track
              </label>
              <select
                value={studyTrack}
                onChange={(e) => setStudyTrack(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm bg-white focus:border-emerald-700 focus:outline-none"
              >
                {STUDY_TRACKS.map((track) => (
                  <option key={track} value={track}>
                    {track}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                <span className="inline-flex items-center gap-1">
                  <GraduationCap className="w-3.5 h-3.5 text-emerald-700" />
                  College / City / Target
                </span>
              </label>
              <input
                type="text"
                maxLength={160}
                value={educationInfo}
                onChange={(e) => setEducationInfo(e.target.value)}
                placeholder="e.g., KGC Lahore · Target KEMU 185+"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-emerald-700 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Study Bio / Goal (optional)
            </label>
            <textarea
              rows={2}
              maxLength={FIELD_LIMITS.communityProfile.bioMax}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="e.g., Targeting 185+ in MDCAT · Focusing on Organic Chemistry & Biology diagrams"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-700 focus:outline-none"
            />
          </div>

          {/* Privacy Control */}
          <label className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={allowDirectMessages}
              onChange={(e) => setAllowDirectMessages(e.target.checked)}
              className="mt-1 w-4 h-4 rounded border-slate-300 text-emerald-700"
            />
            <div className="space-y-0.5">
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                <Shield className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                Allow Direct Messages from Students
              </span>
              <p className="text-xs text-slate-500">
                Turn off if you only want to participate in public Study Rooms and Feed discussions.
              </p>
            </div>
          </label>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl border border-slate-300 px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || processingPhoto || processingCover}
              className="min-h-[44px] rounded-xl bg-emerald-800 px-6 py-2 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { ensureMyCommunityProfile } from '../lib/communityService';
import { clearGoogleWorkspaceSession } from '../lib/googleWorkspaceService';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import { logStudentActivity, recordReferralSignup } from '../lib/libraryService';
import { setMyPresence } from '../lib/presenceService';
import { subscribeMyAdminRecord } from '../lib/rbacService';
import { CONTACT_ADMIN_EMAIL, FIELD_LIMITS, ID_PATTERN, sanitizeText } from '../lib/validation';
import type { AdminPermissionKey, AdminRecord, UserProfile } from '../types/library';

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  loading: boolean;
  isOwner: boolean;
  isAdmin: boolean;
  adminRecord: AdminRecord | null;
  hasPermission: (permission: AdminPermissionKey) => boolean;
  providerNotEnabledHint: boolean;
  clearProviderHint: () => void;
  loginWithEmail: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  registerWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  loginWithGoogle: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function mapAuthErrorMessage(error: unknown): { message: string; notAllowed: boolean } {
  const code = (error as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return { message: 'Invalid email address or password. Please check your credentials and try again.', notAllowed: false };
    case 'auth/invalid-email':
      return { message: 'Please enter a valid email address.', notAllowed: false };
    case 'auth/email-already-in-use':
      return { message: 'An account with this email already exists. Please sign in instead.', notAllowed: false };
    case 'auth/weak-password':
      return { message: 'Password must be at least 6 characters long.', notAllowed: false };
    case 'auth/too-many-requests':
      return { message: 'Too many failed attempts. Please wait a few minutes or reset your password.', notAllowed: false };
    case 'auth/popup-closed-by-user':
      return { message: 'Sign-in window was closed before completing authentication.', notAllowed: false };
    case 'auth/operation-not-allowed':
      return {
        message:
          'Email/Password sign-in is not yet enabled in the Firebase Console. Please enable it under Authentication > Sign-in method, or use Google Sign-In below.',
        notAllowed: true,
      };
    case 'auth/network-request-failed':
      return { message: 'Network error. Please verify your internet connection and try again.', notAllowed: false };
    default:
      return {
        message: error instanceof Error ? error.message : 'Authentication failed. Please try again.',
        notAllowed: false,
      };
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [adminRecord, setAdminRecord] = useState<AdminRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [providerNotEnabledHint, setProviderNotEnabledHint] = useState(false);
  const pendingRegistrationNameRef = React.useRef<string | null>(null);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let unsubAdminRecord: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (unsubAdminRecord) {
        unsubAdminRecord();
        unsubAdminRecord = null;
      }

      setFirebaseUser(user);

      if (!user) {
        clearGoogleWorkspaceSession();
        setProfile(null);
        setAdminRecord(null);
        setLoading(false);
        return;
      }

      unsubAdminRecord = subscribeMyAdminRecord(user.uid, (record) => {
        setAdminRecord(record);
      });

      const userPath = `users/${user.uid}`;
      let autoCreating = false;
      unsubProfile = onSnapshot(
        doc(db, 'users', user.uid),
        async (snapshot) => {
          if (snapshot.exists()) {
            const loadedProfile: UserProfile = {
              ...(snapshot.data() as UserProfile),
              uid: snapshot.id,
            };
            setProfile(loadedProfile);
            setLoading(false);
            void ensureMyCommunityProfile({
              uid: snapshot.id,
              displayName: loadedProfile.fullName || user.displayName || 'Library Student',
            }).catch(() => undefined);
          } else {
            // If email/password registration is actively creating the profile, wait for that write
            if (pendingRegistrationNameRef.current !== null || autoCreating) {
              return;
            }
            autoCreating = true;

            const isVerifiedBootstrappedAdmin =
              (user.email || '').toLowerCase() === CONTACT_ADMIN_EMAIL.toLowerCase() &&
              user.emailVerified === true;
            const cleanName = sanitizeText(
              user.displayName || user.email?.split('@')[0] || 'Student',
              FIELD_LIMITS.user.fullNameMax
            );
            const cleanEmail = sanitizeText(
              user.email || 'student@mdcatblaze.edu',
              FIELD_LIMITS.user.emailMax
            );
            const initialRole = isVerifiedBootstrappedAdmin ? 'admin' : 'student';

            try {
              await setDoc(doc(db, 'users', user.uid), {
                uid: user.uid,
                fullName: cleanName.length >= 2 ? cleanName : 'Library Student',
                email: cleanEmail,
                role: initialRole,
                createdAt: serverTimestamp(),
              });
              await logStudentActivity({
                userId: user.uid,
                userName: cleanName,
                resourceId: user.uid,
                resourceTitle: 'Account Registration',
                action: 'register',
              });
              void ensureMyCommunityProfile({
                uid: user.uid,
                displayName: cleanName.length >= 2 ? cleanName : 'Library Student',
              }).catch(() => undefined);
              const storedRef = localStorage.getItem('mdcat_blaze_ref');
              if (storedRef && ID_PATTERN.test(storedRef) && storedRef !== user.uid) {
                localStorage.removeItem('mdcat_blaze_ref');
                void recordReferralSignup({
                  referrerUid: storedRef,
                  referredUid: user.uid,
                  referredName: cleanName,
                });
              }
            } catch (err) {
              handleFirestoreError(err, OperationType.CREATE, userPath);
            }
          }
        },
        (error) => {
          setLoading(false);
          handleFirestoreError(error, OperationType.GET, userPath);
        }
      );
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
      if (unsubAdminRecord) unsubAdminRecord();
    };
  }, []);

  const isOwner = useMemo(() => {
    if (!firebaseUser) return false;
    return (
      (firebaseUser.email || '').toLowerCase() === CONTACT_ADMIN_EMAIL.toLowerCase() &&
      firebaseUser.emailVerified === true
    );
  }, [firebaseUser]);

  const isAdmin = useMemo(() => {
    if (!firebaseUser) return false;
    if (isOwner) return true;
    if (adminRecord) {
      return adminRecord.status === 'active';
    }
    return profile?.role === 'admin';
  }, [firebaseUser, isOwner, adminRecord, profile]);

  const hasPermission = useMemo(() => {
    return (permission: AdminPermissionKey): boolean => {
      if (!firebaseUser) return false;
      if (isOwner) return true;
      if (adminRecord) {
        return adminRecord.status === 'active' && Boolean(adminRecord.permissions?.[permission]);
      }
      return profile?.role === 'admin';
    };
  }, [firebaseUser, isOwner, adminRecord, profile]);

  const loginWithEmail = async (email: string, password: string, rememberMe: boolean) => {
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setProviderNotEnabledHint(false);
    } catch (error) {
      const mapped = mapAuthErrorMessage(error);
      if (mapped.notAllowed) setProviderNotEnabledHint(true);
      throw new Error(mapped.message);
    }
  };

  const registerWithEmail = async (fullName: string, email: string, password: string) => {
    const cleanName = sanitizeText(fullName, FIELD_LIMITS.user.fullNameMax);
    const cleanEmail = sanitizeText(email, FIELD_LIMITS.user.emailMax);
    pendingRegistrationNameRef.current = cleanName;

    try {
      const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      await updateProfile(credential.user, { displayName: cleanName });

      const userPath = `users/${credential.user.uid}`;
      try {
        await setDoc(doc(db, 'users', credential.user.uid), {
          uid: credential.user.uid,
          fullName: cleanName,
          email: cleanEmail,
          role: 'student',
          createdAt: serverTimestamp(),
        });
      } catch (fsError) {
        handleFirestoreError(fsError, OperationType.CREATE, userPath);
      }

      await logStudentActivity({
        userId: credential.user.uid,
        userName: cleanName,
        resourceId: credential.user.uid,
        resourceTitle: 'Account Registration',
        action: 'register',
      });
      void ensureMyCommunityProfile({
        uid: credential.user.uid,
        displayName: cleanName,
      }).catch(() => undefined);

      const storedRef = localStorage.getItem('mdcat_blaze_ref');
      if (storedRef && ID_PATTERN.test(storedRef) && storedRef !== credential.user.uid) {
        localStorage.removeItem('mdcat_blaze_ref');
        void recordReferralSignup({
          referrerUid: storedRef,
          referredUid: credential.user.uid,
          referredName: cleanName,
        });
      }

      try {
        await sendEmailVerification(credential.user);
      } catch {
        // Non-blocking verification email send
      }
      setProviderNotEnabledHint(false);
    } catch (error) {
      const mapped = mapAuthErrorMessage(error);
      if (mapped.notAllowed) setProviderNotEnabledHint(true);
      throw new Error(mapped.message);
    } finally {
      pendingRegistrationNameRef.current = null;
    }
  };

  const loginWithGoogle = async () => {
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
      setProviderNotEnabledHint(false);
    } catch (error) {
      const mapped = mapAuthErrorMessage(error);
      throw new Error(mapped.message);
    }
  };

  const resetPassword = async (email: string) => {
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (error) {
      const mapped = mapAuthErrorMessage(error);
      throw new Error(mapped.message);
    }
  };

  const logout = async () => {
    clearGoogleWorkspaceSession();
    if (firebaseUser) {
      await setMyPresence(firebaseUser.uid, 'offline', 'Library');
    }
    await signOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        isOwner,
        isAdmin,
        adminRecord,
        hasPermission,
        providerNotEnabledHint,
        clearProviderHint: () => setProviderNotEnabledHint(false),
        loginWithEmail,
        registerWithEmail,
        loginWithGoogle,
        resetPassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}

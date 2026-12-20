import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { firebaseApp, registerAuthInfoProvider } from './firebase';

export const auth = getAuth(firebaseApp);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

registerAuthInfoProvider(() => ({
  userId: auth.currentUser?.uid,
  email: auth.currentUser?.email,
  emailVerified: auth.currentUser?.emailVerified,
  isAnonymous: auth.currentUser?.isAnonymous,
  tenantId: auth.currentUser?.tenantId,
  providerInfo:
    auth.currentUser?.providerData?.map((provider) => ({
      providerId: provider.providerId,
      email: provider.email,
    })) || [],
}));

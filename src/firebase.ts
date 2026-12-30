import { deleteApp, initializeApp } from 'firebase/app'
import { getAnalytics, isSupported } from 'firebase/analytics'
import {
    createUserWithEmailAndPassword,
    deleteUser,
    getAuth,
    signInWithEmailAndPassword,
    signOut,
    updateProfile,
    type User,
} from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'

const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
}

const hasFirebaseConfig =
    Boolean(firebaseConfig.apiKey) &&
    Boolean(firebaseConfig.authDomain) &&
    Boolean(firebaseConfig.projectId) &&
    Boolean(firebaseConfig.appId)

const app = hasFirebaseConfig ? initializeApp(firebaseConfig) : null

export const firebaseReady = Boolean(app)

export const auth = app ? getAuth(app) : null
export const db = app ? getFirestore(app) : null

export const analyticsPromise = isSupported().then((supported) => {
    if (!supported || !app) {
        return null
    }
    return getAnalytics(app)
})

/**
 * Creates a Firebase Auth account using an isolated secondary FirebaseApp
 * instance so the currently signed-in administrator session is never replaced.
 *
 * If `onBeforeCleanup` is provided and throws (for example, Firestore
 * `permission-denied`), any newly created Auth user is automatically deleted
 * so no orphan account is left behind in Firebase Auth.
 */
export async function createAccountWithoutSignOut(
    email: string,
    password: string,
    displayName: string,
    onBeforeCleanup?: (created: {
        uid: string
        email: string
        alreadyExistedInAuth: boolean
    }) => Promise<void>,
): Promise<{ uid: string; email: string }> {
    if (!hasFirebaseConfig) {
        throw new Error('Configuração do Firebase ausente.')
    }

    const normalizedEmail = email.trim().toLowerCase()
    const trimmedName = displayName.trim()
    const secondaryName = `admin-user-creator-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const secondaryApp = initializeApp(firebaseConfig, secondaryName)
    const secondaryAuth = getAuth(secondaryApp)

    let createdNewAuthUser = false
    let authUser: User | null = null

    try {
        try {
            const credential = await createUserWithEmailAndPassword(
                secondaryAuth,
                normalizedEmail,
                password,
            )
            createdNewAuthUser = true
            authUser = credential.user
        } catch (authError) {
            const code =
                typeof authError === 'object' && authError !== null && 'code' in authError
                    ? String((authError as { code?: unknown }).code ?? '')
                    : ''
            if (code !== 'auth/email-already-in-use') {
                throw authError
            }

            // If the Auth account already exists (e.g., left orphaned after a prior Firestore error),
            // verify credentials in the isolated secondary session so the caller can complete
            // the missing Firestore profile if none exists yet.
            try {
                const existingCredential = await signInWithEmailAndPassword(
                    secondaryAuth,
                    normalizedEmail,
                    password,
                )
                authUser = existingCredential.user
            } catch {
                throw authError
            }
        }

        const result = {
            uid: authUser.uid,
            email: authUser.email ?? normalizedEmail,
        }

        if (onBeforeCleanup) {
            try {
                await onBeforeCleanup({
                    ...result,
                    alreadyExistedInAuth: !createdNewAuthUser,
                })
            } catch (callbackError) {
                if (createdNewAuthUser) {
                    await deleteUser(authUser).catch(() => undefined)
                }
                throw callbackError
            }
        }

        if (trimmedName) {
            await updateProfile(authUser, { displayName: trimmedName }).catch(() => undefined)
        }

        return result
    } finally {
        await signOut(secondaryAuth).catch(() => undefined)
        await deleteApp(secondaryApp).catch(() => undefined)
    }
}

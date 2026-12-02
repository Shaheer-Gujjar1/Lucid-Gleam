import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { initializeFirestore } from "firebase/firestore";
import { getAnalytics, isSupported } from "firebase/analytics";

const firebaseConfig = {
  apiKey: "AIzaSyC05I4SVVzwGph3a0azOV3up7-5moQexN0",
  authDomain: "markme-7194b.firebaseapp.com",
  projectId: "markme-7194b",
  storageBucket: "markme-7194b.firebasestorage.app",
  messagingSenderId: "587906651869",
  appId: "1:587906651869:web:51a55907a805ab1b166d34",
  measurementId: "G-53NK34VK12",
};

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const firestore = initializeFirestore(firebaseApp, {
  experimentalAutoDetectLongPolling: true,
});
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account", hd: "uol.edu.pk" });

// Initialize analytics only in supported browser environments
isSupported()
  .then((supported) => {
    if (supported) getAnalytics(firebaseApp);
  })
  .catch(() => {});

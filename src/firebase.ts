import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: "AIzaSyAKVzPJ4qvhS4Tvd52EP3jceEQ3z0Mg_Tw",
  authDomain: "daring-autonomy-lttsj.firebaseapp.com",
  projectId: "daring-autonomy-lttsj",
  storageBucket: "daring-autonomy-lttsj.firebasestorage.app",
  messagingSenderId: "882364304677",
  appId: "1:882364304677:web:03e1709578f4ba810e1ecc"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, "ai-studio-7c9e46c6-1ca2-440d-8bf5-ee8986b850b6");

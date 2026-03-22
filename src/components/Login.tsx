import { signInWithPopup, GoogleAuthProvider } from 'firebase/auth';
import { auth, db } from '../firebase';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { MessageSquare, GraduationCap, ShieldCheck, Zap } from 'lucide-react';
import { motion } from 'motion/react';

export default function Login() {
  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      const result = await signInWithPopup(auth, provider);
      const user = result.user;

      // Create user profile if it doesn't exist
      const userDoc = await getDoc(doc(db, 'users', user.uid));
      if (!userDoc.exists()) {
        await setDoc(doc(db, 'users', user.uid), {
          uid: user.uid,
          displayName: user.displayName || user.email?.split('@')[0] || 'Étudiant',
          email: user.email,
          photoURL: user.photoURL || '',
          createdAt: serverTimestamp()
        });
      }
    } catch (error) {
      console.error("Login error:", error);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 relative z-10">
      <motion.div 
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-4xl grid md:grid-cols-2 bg-white/80 backdrop-blur-2xl rounded-[2.5rem] overflow-hidden shadow-2xl border border-black/5"
      >
        {/* Left Side: Illustration & Branding */}
        <div className="bg-indigo-600/90 backdrop-blur-md p-12 flex flex-col justify-between text-white relative overflow-hidden border-r border-black/5">
          <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -mr-32 -mt-32 blur-3xl" />
          <div className="absolute bottom-0 left-0 w-64 h-64 bg-indigo-400/20 rounded-full -ml-32 -mb-32 blur-3xl" />
          
          <div className="relative z-10">
            <div className="w-16 h-16 bg-white/10 backdrop-blur-md rounded-2xl flex items-center justify-center text-white shadow-xl mb-8 border border-white/20">
              <MessageSquare size={32} />
            </div>
            <h1 className="text-4xl font-bold tracking-tight mb-4 text-white">EduConnect</h1>
            <p className="text-indigo-100 text-lg leading-relaxed font-light">
              La plateforme de messagerie pensée par des étudiants, pour des étudiants. 
              Collaborez, échangez et progressez ensemble.
            </p>
          </div>

          <div className="relative z-10 space-y-6 mt-12">
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 rounded-full bg-white/10 backdrop-blur-sm flex items-center justify-center border border-white/10">
                <GraduationCap size={20} className="text-indigo-100" />
              </div>
              <p className="text-sm font-medium text-indigo-50">Réservé au monde universitaire</p>
            </div>
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 rounded-full bg-white/10 backdrop-blur-sm flex items-center justify-center border border-white/10">
                <ShieldCheck size={20} className="text-indigo-100" />
              </div>
              <p className="text-sm font-medium text-indigo-50">Sécurisé et confidentiel</p>
            </div>
            <div className="flex items-center gap-4">
              <div className="w-10 h-10 rounded-full bg-white/10 backdrop-blur-sm flex items-center justify-center border border-white/10">
                <Zap size={20} className="text-indigo-100" />
              </div>
              <p className="text-sm font-medium text-indigo-50">Instantané et fluide</p>
            </div>
          </div>
        </div>

        {/* Right Side: Login Form */}
        <div className="p-12 flex flex-col justify-center items-center text-center relative">
          <div className="absolute inset-0 bg-gradient-to-b from-black/5 to-transparent pointer-events-none" />
          
          <h2 className="text-3xl font-bold text-gray-900 mb-2 tracking-tight relative z-10">Bienvenue !</h2>
          <p className="text-gray-500 mb-10 relative z-10">Connectez-vous pour rejoindre votre communauté étudiante.</p>
          
          <button
            onClick={handleLogin}
            className="relative z-10 w-full flex items-center justify-center gap-3 px-6 py-4 bg-white hover:bg-gray-50 border border-gray-200 rounded-2xl text-gray-700 font-semibold transition-all shadow-sm active:scale-[0.98] group"
          >
            <div className="bg-white p-1 rounded-full group-hover:scale-110 transition-transform">
              <img 
                src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" 
                alt="Google" 
                className="w-5 h-5"
              />
            </div>
            Continuer avec Google
          </button>

          <p className="mt-10 text-xs text-gray-400 max-w-xs relative z-10">
            En vous connectant, vous acceptez nos conditions d'utilisation et notre politique de confidentialité.
          </p>
        </div>
      </motion.div>
    </div>
  );
}

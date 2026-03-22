import { useState, useEffect } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDocFromServer } from 'firebase/firestore';
import { auth, db } from './firebase';
import Login from './components/Login';
import Sidebar from './components/Sidebar';
import ChatRoomComponent from './components/ChatRoom';
import ProfileModal from './components/ProfileModal';
import ErrorBoundary from './components/ErrorBoundary';
import FuturisticBackground from './components/FuturisticBackground';
import { ChatRoom, DirectChat } from './types';
import { MessageSquare, Hash } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import { Toaster } from 'sonner';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedRoom, setSelectedRoom] = useState<ChatRoom | DirectChat | null>(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  useEffect(() => {
    async function testConnection() {
      try {
        // Test connection to Firestore
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        if (error instanceof Error && error.message.includes('the client is offline')) {
          console.error("Please check your Firebase configuration. The client is offline.");
        }
      }
    }
    testConnection();

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUser(user);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center relative overflow-hidden">
        <FuturisticBackground />
        <div className="flex flex-col items-center gap-4 relative z-10">
          <div className="w-16 h-16 bg-white/80 backdrop-blur-xl border border-indigo-100 rounded-2xl flex items-center justify-center text-indigo-600 shadow-xl animate-pulse">
            <MessageSquare size={32} />
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 bg-indigo-600 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
            <div className="w-2 h-2 bg-indigo-600 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
            <div className="w-2 h-2 bg-indigo-600 rounded-full animate-bounce"></div>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="relative min-h-screen bg-slate-50 overflow-hidden">
        <FuturisticBackground />
        <div className="relative z-10 h-full">
          <Login />
        </div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <div className="h-screen bg-slate-50 flex overflow-hidden font-sans relative">
        <FuturisticBackground />
        <div className="absolute inset-0 bg-gradient-to-br from-indigo-50/50 via-transparent to-purple-50/50 pointer-events-none z-0" />
        
        <Toaster position="top-right" expand={false} richColors />
        
        <div className="flex w-full h-full relative z-10 p-2 md:p-4 gap-2 md:gap-4">
          <div className="h-full rounded-2xl overflow-hidden border border-black/5 shadow-2xl bg-white/60 backdrop-blur-xl">
            <Sidebar 
              onSelectRoom={setSelectedRoom} 
              onOpenProfile={() => setIsProfileModalOpen(true)}
              selectedRoomId={selectedRoom?.id} 
            />
          </div>
          
          <ProfileModal 
            isOpen={isProfileModalOpen} 
            onClose={() => setIsProfileModalOpen(false)} 
          />
          
          <main className="flex-1 h-full overflow-hidden rounded-2xl border border-black/5 shadow-2xl bg-white/60 backdrop-blur-xl">
            <AnimatePresence mode="wait">
              {selectedRoom ? (
                <motion.div
                  key={selectedRoom.id}
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  className="h-full"
                >
                  <ChatRoomComponent room={selectedRoom} />
                </motion.div>
              ) : (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="h-full flex flex-col items-center justify-center text-center space-y-6 p-8"
                >
                  <div className="w-24 h-24 bg-white/80 rounded-[2rem] shadow-xl border border-black/5 flex items-center justify-center text-indigo-600 backdrop-blur-md">
                    <Hash size={48} />
                  </div>
                  <div className="max-w-md">
                    <h2 className="text-3xl font-bold text-gray-900 mb-3 tracking-tight">Bienvenue sur EduConnect</h2>
                    <p className="text-gray-500 text-lg">
                      Sélectionnez un salon dans la barre latérale pour commencer à discuter avec d'autres étudiants ou créez-en un nouveau.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-4 w-full max-w-sm mt-8">
                    <div className="p-5 bg-white/80 backdrop-blur-md rounded-2xl border border-black/5 shadow-sm text-left hover:bg-white transition-colors">
                      <div className="w-10 h-10 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center mb-4 border border-indigo-100">
                        <Hash size={20} />
                      </div>
                      <p className="text-xs font-bold text-indigo-400 uppercase mb-1 tracking-wider">Salons</p>
                      <p className="text-sm text-gray-600">Rejoignez des groupes par matière ou projet.</p>
                    </div>
                    <div className="p-5 bg-white/80 backdrop-blur-md rounded-2xl border border-black/5 shadow-sm text-left hover:bg-white transition-colors">
                      <div className="w-10 h-10 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center mb-4 border border-emerald-100">
                        <MessageSquare size={20} />
                      </div>
                      <p className="text-xs font-bold text-emerald-400 uppercase mb-1 tracking-wider">Direct</p>
                      <p className="text-sm text-gray-600">Échangez en temps réel avec vos pairs.</p>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </main>
        </div>
      </div>
    </ErrorBoundary>
  );
}



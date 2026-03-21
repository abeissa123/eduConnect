import { useState, useEffect } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from './firebase';
import Login from './components/Login';
import Sidebar from './components/Sidebar';
import ChatRoomComponent from './components/ChatRoom';
import ProfileModal from './components/ProfileModal';
import { ChatRoom } from './types';
import { MessageSquare, Hash } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import { Toaster } from 'sonner';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedRoom, setSelectedRoom] = useState<ChatRoom | null>(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUser(user);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-16 h-16 bg-indigo-600 rounded-2xl flex items-center justify-center text-white shadow-xl animate-pulse">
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
    return <Login />;
  }

  return (
    <div className="h-screen bg-[#F8F9FA] flex overflow-hidden font-sans">
      <Toaster position="top-right" expand={false} richColors />
      <Sidebar 
        onSelectRoom={setSelectedRoom} 
        onOpenProfile={() => setIsProfileModalOpen(true)}
        selectedRoomId={selectedRoom?.id} 
      />
      
      <ProfileModal 
        isOpen={isProfileModalOpen} 
        onClose={() => setIsProfileModalOpen(false)} 
      />
      
      <main className="flex-1 h-full p-4 md:p-6 overflow-hidden">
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
              className="h-full flex flex-col items-center justify-center text-center space-y-6"
            >
              <div className="w-24 h-24 bg-white rounded-[2rem] shadow-xl border border-black/5 flex items-center justify-center text-indigo-600">
                <Hash size={48} />
              </div>
              <div className="max-w-md">
                <h2 className="text-2xl font-bold text-gray-900 mb-2">Bienvenue sur EduConnect</h2>
                <p className="text-gray-500">
                  Sélectionnez un salon dans la barre latérale pour commencer à discuter avec d'autres étudiants ou créez-en un nouveau.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4 w-full max-w-sm">
                <div className="p-4 bg-white rounded-2xl border border-black/5 shadow-sm text-left">
                  <div className="w-8 h-8 bg-indigo-50 text-indigo-600 rounded-lg flex items-center justify-center mb-3">
                    <Hash size={16} />
                  </div>
                  <p className="text-xs font-bold text-gray-400 uppercase mb-1">Salons</p>
                  <p className="text-sm text-gray-600">Rejoignez des groupes par matière ou projet.</p>
                </div>
                <div className="p-4 bg-white rounded-2xl border border-black/5 shadow-sm text-left">
                  <div className="w-8 h-8 bg-emerald-50 text-emerald-600 rounded-lg flex items-center justify-center mb-3">
                    <MessageSquare size={16} />
                  </div>
                  <p className="text-xs font-bold text-gray-400 uppercase mb-1">Direct</p>
                  <p className="text-sm text-gray-600">Échangez en temps réel avec vos pairs.</p>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

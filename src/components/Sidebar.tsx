import { useState, useEffect, useRef } from 'react';
import { 
  collection, 
  query, 
  orderBy, 
  onSnapshot, 
  addDoc, 
  serverTimestamp,
  doc
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { ChatRoom, UserProfile } from '../types';
import { Hash, Plus, LogOut, User as UserIcon, MessageSquare, Bell, Settings, School, GraduationCap, Search, X } from 'lucide-react';
import { signOut } from 'firebase/auth';
import { toast } from 'sonner';

interface SidebarProps {
  onSelectRoom: (room: ChatRoom) => void;
  onOpenProfile: () => void;
  selectedRoomId?: string;
}

export default function Sidebar({ onSelectRoom, onOpenProfile, selectedRoomId }: SidebarProps) {
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomDesc, setNewRoomDesc] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  
  // Track last viewed time for each room
  const [lastViewed, setLastViewed] = useState<Record<string, number>>(() => {
    const saved = localStorage.getItem('educonnect_last_viewed');
    return saved ? JSON.parse(saved) : {};
  });

  const prevRoomsRef = useRef<ChatRoom[]>([]);

  // Listen for user profile changes
  useEffect(() => {
    if (!auth.currentUser) return;
    
    const unsubscribe = onSnapshot(doc(db, 'users', auth.currentUser.uid), (doc) => {
      if (doc.exists()) {
        setUserProfile(doc.data() as UserProfile);
      }
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const q = query(collection(db, 'rooms'), orderBy('lastMessageAt', 'desc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const roomsData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as ChatRoom[];

      // Check for new messages to trigger notifications
      roomsData.forEach(room => {
        const prevRoom = prevRoomsRef.current.find(r => r.id === room.id);
        
        // If the lastMessageAt has changed and it's not the currently selected room
        if (prevRoom && room.lastMessageAt && prevRoom.lastMessageAt) {
          const newTime = room.lastMessageAt.toMillis();
          const oldTime = prevRoom.lastMessageAt.toMillis();
          
          if (newTime > oldTime && room.id !== selectedRoomId) {
            toast.info(`Nouveau message dans #${room.name}`, {
              description: "Cliquez sur 'Rejoindre' pour voir la discussion",
              action: {
                label: 'Rejoindre',
                onClick: () => onSelectRoom(room)
              },
              icon: <Bell size={16} />
            });
          }
        }
      });

      setRooms(roomsData);
      prevRoomsRef.current = roomsData;
    });

    return () => unsubscribe();
  }, [selectedRoomId, onSelectRoom]);

  const selectedRoomLastMessageAt = rooms.find(r => r.id === selectedRoomId)?.lastMessageAt;

  // Update last viewed when room is selected OR when new messages arrive in the selected room
  useEffect(() => {
    if (selectedRoomId) {
      const now = Date.now();
      setLastViewed(prev => {
        const updated = { ...prev, [selectedRoomId]: now };
        localStorage.setItem('educonnect_last_viewed', JSON.stringify(updated));
        return updated;
      });
    }
  }, [selectedRoomId, selectedRoomLastMessageAt]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoomName.trim() || !auth.currentUser) return;

    try {
      await addDoc(collection(db, 'rooms'), {
        name: newRoomName.trim(),
        description: newRoomDesc.trim(),
        createdBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
        lastMessageAt: serverTimestamp()
      });
      
      setNewRoomName('');
      setNewRoomDesc('');
      setShowCreateModal(false);
      toast.success("Salon créé avec succès !");
    } catch (error) {
      console.error("Error creating room:", error);
      toast.error("Erreur lors de la création du salon.");
    }
  };

  const isUnread = (room: ChatRoom) => {
    if (!room.lastMessageAt) return false;
    const lastMsgTime = room.lastMessageAt.toMillis();
    const lastViewTime = lastViewed[room.id] || 0;
    return lastMsgTime > lastViewTime && room.id !== selectedRoomId;
  };

  const handleSignOut = () => {
    signOut(auth);
  };

  return (
    <div className="w-full md:w-80 h-full flex flex-col bg-white border-r border-black/5">
      {/* User Profile */}
      <div className="p-6 border-b border-black/5">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-lg shadow-indigo-200">
              <MessageSquare size={22} />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-gray-900">EduConnect</h1>
          </div>
          <div className="flex items-center gap-1">
            <button 
              onClick={onOpenProfile}
              className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
              title="Paramètres du profil"
            >
              <Settings size={18} />
            </button>
            <button 
              onClick={handleSignOut}
              className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
              title="Déconnexion"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-3 p-3 bg-gray-50 rounded-xl border border-black/5">
          <div className="flex items-center gap-3">
            {userProfile?.photoURL ? (
              <img 
                src={userProfile.photoURL} 
                alt="Profile" 
                className="w-10 h-10 rounded-full border border-white shadow-sm object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600">
                <UserIcon size={20} />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-gray-900 truncate">
                {userProfile?.displayName || auth.currentUser?.displayName || 'Étudiant'}
              </p>
              <p className="text-[10px] text-gray-500 truncate">
                {auth.currentUser?.email}
              </p>
            </div>
          </div>
          
          {(userProfile?.university || userProfile?.major) && (
            <div className="pt-2 border-t border-black/5 space-y-1">
              {userProfile?.university && (
                <div className="flex items-center gap-2 text-[10px] text-gray-600">
                  <School size={12} className="text-gray-400" />
                  <span className="truncate">{userProfile.university}</span>
                </div>
              )}
              {userProfile?.major && (
                <div className="flex items-center gap-2 text-[10px] text-gray-600">
                  <GraduationCap size={12} className="text-gray-400" />
                  <span className="truncate">{userProfile.major}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      
      {/* Search Bar */}
      <div className="px-6 py-2">
        <div className="relative group">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Search size={16} className="text-gray-400 group-focus-within:text-indigo-500 transition-colors" />
          </div>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Rechercher un salon..."
            className="w-full pl-10 pr-10 py-2 bg-gray-50 border border-black/5 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 focus:bg-white outline-none transition-all"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Rooms List */}
      <div className="flex-1 overflow-y-auto p-4 space-y-1">
        <div className="flex items-center justify-between px-2 mb-2">
          <h2 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Salons</h2>
          <button 
            onClick={() => setShowCreateModal(true)}
            className="p-1 text-indigo-600 hover:bg-indigo-50 rounded-md transition-colors"
          >
            <Plus size={18} />
          </button>
        </div>

        {rooms
          .filter(room => room.name.toLowerCase().includes(searchTerm.toLowerCase()))
          .map((room) => {
            const unread = isUnread(room);
            return (
              <button
                key={room.id}
                onClick={() => onSelectRoom(room)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all relative ${
                  selectedRoomId === room.id 
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100' 
                    : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                }`}
              >
                <Hash size={18} className={selectedRoomId === room.id ? 'text-indigo-200' : 'text-gray-400'} />
                <span className={`text-sm truncate flex-1 text-left ${unread ? 'font-bold text-gray-900' : 'font-medium'}`}>
                  {room.name}
                </span>
                {unread && (
                  <div className="w-2 h-2 bg-indigo-600 rounded-full animate-pulse" />
                )}
              </button>
            );
          })}
        
        {rooms.filter(room => room.name.toLowerCase().includes(searchTerm.toLowerCase())).length === 0 && (
          <div className="text-center py-8">
            <p className="text-xs text-gray-400 italic">Aucun salon trouvé</p>
          </div>
        )}
      </div>

      {/* Create Room Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl border border-black/5">
            <h3 className="text-xl font-bold text-gray-900 mb-4">Créer un nouveau salon</h3>
            <form onSubmit={handleCreateRoom} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Nom du salon</label>
                <input
                  type="text"
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder="ex: Mathématiques L1"
                  className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Description (optionnel)</label>
                <textarea
                  value={newRoomDesc}
                  onChange={(e) => setNewRoomDesc(e.target.value)}
                  placeholder="De quoi parle ce salon ?"
                  className="w-full px-4 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all h-24 resize-none"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="flex-1 px-4 py-2 text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl font-medium transition-colors"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="flex-1 px-4 py-2 text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl font-medium shadow-lg shadow-indigo-100 transition-all"
                >
                  Créer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

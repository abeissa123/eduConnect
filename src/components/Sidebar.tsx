import { useState, useEffect, useRef } from 'react';
import { 
  collection, 
  query, 
  orderBy, 
  onSnapshot, 
  addDoc, 
  serverTimestamp,
  doc,
  deleteDoc,
  getDocFromServer,
  Timestamp,
  where,
  setDoc
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { ChatRoom, UserProfile } from '../types';
import NotificationManager from './NotificationManager';
import { Hash, Plus, LogOut, User as UserIcon, MessageSquare, Bell, Settings, School, GraduationCap, Search, X, MoreVertical, EyeOff, Trash2, ChevronLeft, ChevronRight, UserPlus, MessageCircle } from 'lucide-react';
import { signOut } from 'firebase/auth';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'motion/react';
import { DirectChat } from '../types';

interface SidebarProps {
  onSelectRoom: (room: ChatRoom | DirectChat) => void;
  onOpenProfile: () => void;
  selectedRoomId?: string;
}

export default function Sidebar({ onSelectRoom, onOpenProfile, selectedRoomId }: SidebarProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [directChats, setDirectChats] = useState<DirectChat[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [showUserSearch, setShowUserSearch] = useState(false);
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomDesc, setNewRoomDesc] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [contextMenu, setContextMenu] = useState<{ roomId: string, x: number, y: number } | null>(null);
  const [deletingRoom, setDeletingRoom] = useState<ChatRoom | null>(null);
  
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

  // Listen for Direct Chats
  useEffect(() => {
    if (!auth.currentUser) return;
    
    const q = query(
      collection(db, 'direct_chats'), 
      where('participants', 'array-contains', auth.currentUser.uid),
      orderBy('lastMessageAt', 'desc')
    );
    
    const unsubscribe = onSnapshot(q, async (snapshot) => {
      const chats = snapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() } as DirectChat))
        .filter(chat => chat.participants.includes(auth.currentUser!.uid));
      
      // Fetch other user profiles for each chat
      const chatsWithProfiles = await Promise.all(chats.map(async (chat) => {
        const otherUserId = chat.participants.find(id => id !== auth.currentUser!.uid);
        if (!otherUserId) return chat;
        
        const userDoc = await getDocFromServer(doc(db, 'users', otherUserId));
        if (userDoc.exists()) {
          return { ...chat, otherUser: userDoc.data() as UserProfile };
        }
        return chat;
      }));
      
      setDirectChats(chatsWithProfiles);
    });

    return () => unsubscribe();
  }, []);

  // Fetch users for search
  useEffect(() => {
    if (!showUserSearch) return;
    
    const q = query(collection(db, 'users'), orderBy('displayName'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const usersData = snapshot.docs
        .map(doc => doc.data() as UserProfile)
        .filter(u => u.uid !== auth.currentUser?.uid);
      setUsers(usersData);
    });

    return () => unsubscribe();
  }, [showUserSearch]);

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

  const handleStartDirectChat = async (otherUser: UserProfile) => {
    if (!auth.currentUser) return;
    
    const participants = [auth.currentUser.uid, otherUser.uid].sort();
    const chatId = participants.join('_');
    
    try {
      // Check if chat already exists
      const chatRef = doc(db, 'direct_chats', chatId);
      const chatDoc = await getDocFromServer(chatRef);
      
      if (!chatDoc.exists()) {
        await setDoc(chatRef, {
          id: chatId,
          participants,
          createdAt: serverTimestamp(),
          lastMessageAt: serverTimestamp(),
          lastMessageText: 'Nouvelle conversation'
        });
      }
      
      const chat: DirectChat = {
        id: chatId,
        participants,
        createdAt: Timestamp.now() as any,
        otherUser
      };
      
      onSelectRoom(chat);
      setShowUserSearch(false);
      setUserSearchQuery('');
    } catch (error) {
      console.error("Error starting direct chat:", error);
      toast.error("Erreur lors du lancement de la conversation.");
    }
  };

  const isUnread = (room: ChatRoom | DirectChat) => {
    if (!room.lastMessageAt) return false;
    const lastMsgTime = room.lastMessageAt.toMillis();
    const lastViewTime = lastViewed[room.id] || 0;
    return lastMsgTime > lastViewTime && room.id !== selectedRoomId;
  };

  const handleSignOut = () => {
    signOut(auth);
  };

  const handleContextMenu = (e: React.MouseEvent, roomId: string) => {
    e.preventDefault();
    setContextMenu({
      roomId,
      x: e.clientX,
      y: e.clientY
    });
  };

  const markAsUnread = (roomId: string) => {
    setLastViewed(prev => {
      const updated = { ...prev, [roomId]: 0 };
      localStorage.setItem('educonnect_last_viewed', JSON.stringify(updated));
      return updated;
    });
    setContextMenu(null);
    toast.success("Salon marqué comme non lu");
  };

  const handleDeleteRoom = async () => {
    if (!deletingRoom || !auth.currentUser) return;

    try {
      await deleteDoc(doc(db, 'rooms', deletingRoom.id));
      setDeletingRoom(null);
      setContextMenu(null);
      toast.success("Salon supprimé avec succès");
    } catch (error) {
      console.error("Error deleting room:", error);
      toast.error("Erreur lors de la suppression du salon.");
    }
  };

  const isAdmin = userProfile?.role === 'admin' || auth.currentUser?.email === 'abeissajean66@gmail.com';

  useEffect(() => {
    const handleClickOutside = () => setContextMenu(null);
    window.addEventListener('click', handleClickOutside);
    return () => window.removeEventListener('click', handleClickOutside);
  }, []);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 1024) {
        setIsCollapsed(true);
      } else {
        setIsCollapsed(false);
      }
    };
    
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <motion.div 
      animate={{ width: isCollapsed ? 80 : 320 }}
      transition={{ type: 'spring', damping: 25, stiffness: 200 }}
      className="h-full flex flex-col bg-white border-r border-black/5 relative group/sidebar"
    >
      {/* Collapse Toggle */}
      <button
        onClick={() => setIsCollapsed(!isCollapsed)}
        className="absolute -right-3 top-20 w-6 h-6 bg-white border border-black/5 rounded-full flex items-center justify-center text-gray-400 hover:text-indigo-600 shadow-sm z-50 transition-all opacity-0 group-hover/sidebar:opacity-100"
      >
        {isCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
      </button>

      {/* User Profile */}
      <div className={`p-6 border-b border-black/5 ${isCollapsed ? 'px-4' : ''}`}>
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 flex-shrink-0 flex items-center justify-center text-white shadow-lg shadow-indigo-200">
              <MessageSquare size={22} />
            </div>
            {!isCollapsed && (
              <motion.h1 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="text-xl font-bold tracking-tight text-gray-900 truncate"
              >
                EduConnect
              </motion.h1>
            )}
          </div>
          {!isCollapsed && (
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
          )}
        </div>

        <div className={`flex flex-col gap-3 bg-gray-50 rounded-xl border border-black/5 overflow-hidden ${isCollapsed ? 'p-1 items-center' : 'p-3'}`}>
          <div className="flex items-center gap-3 w-full">
            {userProfile?.photoURL ? (
              <img 
                src={userProfile.photoURL} 
                alt="Profile" 
                className="w-10 h-10 rounded-full border border-white shadow-sm object-cover flex-shrink-0"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-indigo-100 flex-shrink-0 flex items-center justify-center text-indigo-600">
                <UserIcon size={20} />
              </div>
            )}
            {!isCollapsed && (
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-gray-900 truncate">
                  {userProfile?.displayName || auth.currentUser?.displayName || 'Étudiant'}
                </p>
                <p className="text-[10px] text-gray-500 truncate">
                  {auth.currentUser?.email}
                </p>
              </div>
            )}
          </div>
          
          {!isCollapsed && (userProfile?.university || userProfile?.major) && (
            <motion.div 
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              className="pt-2 border-t border-black/5 space-y-1"
            >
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
            </motion.div>
          )}
        </div>
      </div>
      
      {/* Search Bar */}
      {!isCollapsed && (
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="px-6 py-2"
        >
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
        </motion.div>
      )}

      {/* Notification Prompt */}
      {!isCollapsed && (
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="px-6 py-2"
        >
          <NotificationManager inline={true} />
        </motion.div>
      )}

      {/* Rooms List */}
      <div className={`flex-1 overflow-y-auto space-y-4 ${isCollapsed ? 'p-2' : 'p-4'}`}>
        {/* Public Rooms Section */}
        <div className="space-y-1">
          <div className={`flex items-center justify-between mb-2 ${isCollapsed ? 'px-0 justify-center' : 'px-2'}`}>
            {!isCollapsed && <h2 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Salons</h2>}
            <button 
              onClick={() => setShowCreateModal(true)}
              className={`p-1 text-indigo-600 hover:bg-indigo-50 rounded-md transition-colors ${isCollapsed ? 'w-10 h-10 flex items-center justify-center' : ''}`}
              title="Créer un salon"
            >
              <Plus size={isCollapsed ? 20 : 18} />
            </button>
          </div>

          {rooms
            .filter(room => isCollapsed || room.name.toLowerCase().includes(searchTerm.toLowerCase()))
            .map((room) => {
              const unread = isUnread(room);
              return (
                <button
                  key={room.id}
                  onClick={() => onSelectRoom(room)}
                  onContextMenu={(e) => handleContextMenu(e, room.id)}
                  title={isCollapsed ? room.name : undefined}
                  className={`w-full flex items-center rounded-xl transition-all relative group/room ${
                    isCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'
                  } ${
                    selectedRoomId === room.id 
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-100' 
                      : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
                >
                  <Hash size={18} className={`flex-shrink-0 ${selectedRoomId === room.id ? 'text-indigo-200' : 'text-gray-400'}`} />
                  {!isCollapsed && (
                    <span className={`text-sm truncate flex-1 text-left ${unread ? 'font-bold text-gray-900' : 'font-medium'}`}>
                      {room.name}
                    </span>
                  )}
                  {unread && (
                    <div className={`bg-indigo-600 rounded-full animate-pulse ${isCollapsed ? 'absolute top-1 right-1 w-2 h-2' : 'w-2 h-2'}`} />
                  )}
                  {!isCollapsed && (
                    <div 
                      className={`opacity-0 group-hover/room:opacity-100 p-1 rounded-md hover:bg-black/5 transition-opacity ${selectedRoomId === room.id ? 'hover:bg-white/10' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleContextMenu(e as any, room.id);
                      }}
                    >
                      <MoreVertical size={14} />
                    </div>
                  )}
                </button>
              );
            })}
        </div>

        {/* Direct Messages Section */}
        <div className="space-y-1">
          <div className={`flex items-center justify-between mb-2 ${isCollapsed ? 'px-0 justify-center' : 'px-2'}`}>
            {!isCollapsed && <h2 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Direct</h2>}
            <button 
              onClick={() => setShowUserSearch(true)}
              className={`p-1 text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors ${isCollapsed ? 'w-10 h-10 flex items-center justify-center' : ''}`}
              title="Nouvelle discussion"
            >
              <UserPlus size={isCollapsed ? 20 : 18} />
            </button>
          </div>

          {directChats
            .filter(chat => isCollapsed || chat.otherUser?.displayName.toLowerCase().includes(searchTerm.toLowerCase()))
            .map((chat) => {
              const unread = isUnread(chat);
              return (
                <button
                  key={chat.id}
                  onClick={() => onSelectRoom(chat)}
                  title={isCollapsed ? chat.otherUser?.displayName : undefined}
                  className={`w-full flex items-center rounded-xl transition-all relative group/room ${
                    isCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'
                  } ${
                    selectedRoomId === chat.id 
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-100' 
                      : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
                >
                  {chat.otherUser?.photoURL ? (
                    <img 
                      src={chat.otherUser.photoURL} 
                      alt="" 
                      className="w-5 h-5 rounded-full object-cover flex-shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <UserIcon size={18} className={`flex-shrink-0 ${selectedRoomId === chat.id ? 'text-emerald-200' : 'text-gray-400'}`} />
                  )}
                  {!isCollapsed && (
                    <div className="flex-1 min-w-0 text-left">
                      <p className={`text-sm truncate ${unread ? 'font-bold text-gray-900' : 'font-medium'}`}>
                        {chat.otherUser?.displayName || 'Utilisateur'}
                      </p>
                      {chat.lastMessageText && (
                        <p className={`text-[10px] truncate ${selectedRoomId === chat.id ? 'text-emerald-100' : 'text-gray-400'}`}>
                          {chat.lastMessageText}
                        </p>
                      )}
                    </div>
                  )}
                  {unread && (
                    <div className={`bg-emerald-600 rounded-full animate-pulse ${isCollapsed ? 'absolute top-1 right-1 w-2 h-2' : 'w-2 h-2'}`} />
                  )}
                </button>
              );
            })}
        </div>
        
        {!isCollapsed && rooms.length === 0 && directChats.length === 0 && (
          <div className="text-center py-8">
            <p className="text-xs text-gray-400 italic">Aucun salon trouvé</p>
          </div>
        )}
      </div>

      {/* User Search Modal */}
      <AnimatePresence>
        {showUserSearch && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-white rounded-2xl w-full max-w-md p-6 shadow-2xl border border-black/5 flex flex-col max-h-[80vh]"
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-xl font-bold text-gray-900">Nouvelle discussion</h3>
                <button onClick={() => setShowUserSearch(false)} className="p-2 hover:bg-gray-100 rounded-full">
                  <X size={20} />
                </button>
              </div>

              <div className="relative mb-4">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
                <input 
                  type="text"
                  placeholder="Rechercher un étudiant..."
                  value={userSearchQuery}
                  onChange={(e) => setUserSearchQuery(e.target.value)}
                  className="w-full pl-10 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-xl focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
                />
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-2">
                {users
                  .filter(u => u.displayName.toLowerCase().includes(userSearchQuery.toLowerCase()))
                  .map(user => (
                    <button
                      key={user.uid}
                      onClick={() => handleStartDirectChat(user)}
                      className="w-full flex items-center gap-3 p-3 rounded-xl hover:bg-gray-50 transition-colors text-left group"
                    >
                      {user.photoURL ? (
                        <img src={user.photoURL} alt="" className="w-10 h-10 rounded-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600">
                          <UserIcon size={20} />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-gray-900 truncate">{user.displayName}</p>
                        <p className="text-xs text-gray-500 truncate">{user.major || user.university || 'Étudiant'}</p>
                      </div>
                      <MessageCircle size={18} className="text-gray-300 group-hover:text-emerald-500 transition-colors" />
                    </button>
                  ))}
                {users.length === 0 && (
                  <div className="text-center py-8 text-gray-400">
                    <p>Aucun étudiant trouvé</p>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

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
      {/* Context Menu */}
      <AnimatePresence>
        {contextMenu && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            style={{ top: contextMenu.y, left: contextMenu.x }}
            className="fixed z-[100] bg-white rounded-xl shadow-2xl border border-black/5 p-1.5 min-w-[160px]"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => markAsUnread(contextMenu.roomId)}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-indigo-50 hover:text-indigo-600 rounded-lg transition-colors"
            >
              <EyeOff size={16} />
              Marquer comme non lu
            </button>
            {(isAdmin || rooms.find(r => r.id === contextMenu.roomId)?.createdBy === auth.currentUser?.uid) && (
              <button
                onClick={() => {
                  const room = rooms.find(r => r.id === contextMenu.roomId);
                  if (room) setDeletingRoom(room);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              >
                <Trash2 size={16} />
                Supprimer le salon
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deletingRoom && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-white rounded-2xl w-full max-w-sm p-6 shadow-2xl border border-black/5"
            >
              <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-4">
                <Trash2 size={24} />
              </div>
              <h3 className="text-lg font-bold text-gray-900 text-center mb-2">Supprimer le salon ?</h3>
              <p className="text-sm text-gray-500 text-center mb-6">
                Êtes-vous sûr de vouloir supprimer le salon <span className="font-bold text-gray-900">#{deletingRoom.name}</span> ? Cette action est irréversible et supprimera tous les messages.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setDeletingRoom(null)}
                  className="flex-1 px-4 py-2 text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl font-medium transition-colors"
                >
                  Annuler
                </button>
                <button
                  onClick={handleDeleteRoom}
                  className="flex-1 px-4 py-2 text-white bg-red-600 hover:bg-red-700 rounded-xl font-medium shadow-lg shadow-red-100 transition-all"
                >
                  Supprimer
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

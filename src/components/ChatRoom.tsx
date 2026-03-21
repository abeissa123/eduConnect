import { useState, useEffect, useRef } from 'react';
import { 
  collection, 
  query, 
  orderBy, 
  onSnapshot, 
  addDoc, 
  serverTimestamp, 
  doc, 
  updateDoc,
  setDoc,
  deleteDoc,
  where,
  limit
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { Message, ChatRoom, ReadReceipt, TypingIndicator, Call } from '../types';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Send, Hash, User as UserIcon, CheckCheck, Smile, MoreHorizontal, Video, Phone, PhoneOff, Loader2, Reply, X, Info, MessageSquare, Users, Calendar } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import CallOverlay from './CallOverlay';

interface ChatRoomProps {
  room: ChatRoom;
}

const COMMON_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '👏', '✅'];

export default function ChatRoomComponent({ room }: ChatRoomProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [readReceipts, setReadReceipts] = useState<ReadReceipt[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingIndicator[]>([]);
  const [activeCall, setActiveCall] = useState<Call | null>(null);
  const [notification, setNotification] = useState<{ message: string, type: 'info' | 'success' } | null>(null);
  const [isCalling, setIsCalling] = useState(false);
  const [callType, setCallType] = useState<'voice' | 'video'>('video');
  const [newMessage, setNewMessage] = useState('');
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [showStats, setShowStats] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeEmojiPicker, setActiveEmojiPicker] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const prevCallRef = useRef<Call | null>(null);

  // Notification timeout
  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  // Call notifications logic
  useEffect(() => {
    if (activeCall && !prevCallRef.current) {
      // Call started - notify if not started by me
      if (activeCall.startedBy !== auth.currentUser?.uid) {
        setNotification({
          message: `${activeCall.startedByName} a lancé un appel ${activeCall.type === 'video' ? 'vidéo' : 'vocal'}.`,
          type: 'success'
        });
      }
    } else if (!activeCall && prevCallRef.current) {
      // Call ended
      setNotification({
        message: "L'appel est terminé.",
        type: 'info'
      });
    }
    prevCallRef.current = activeCall;
  }, [activeCall]);

  // Update read receipt
  useEffect(() => {
    if (!room.id || !auth.currentUser) return;

    const updateReadStatus = async () => {
      const user = auth.currentUser;
      if (!user) return;
      
      try {
        await setDoc(doc(db, 'rooms', room.id, 'readReceipts', user.uid), {
          userId: user.uid,
          displayName: user.displayName,
          photoURL: user.photoURL,
          lastReadAt: serverTimestamp()
        });
      } catch (error) {
        console.error("Error updating read receipt:", error);
      }
    };

    updateReadStatus();
    
    if (messages.length > 0) {
      updateReadStatus();
    }
  }, [room.id, messages.length]);

  // Typing indicator logic
  useEffect(() => {
    if (!room.id || !auth.currentUser) return;

    const user = auth.currentUser;
    const typingDocRef = doc(db, 'rooms', room.id, 'typing', user.uid);

    const setTypingStatus = async (isTyping: boolean) => {
      try {
        if (isTyping) {
          await setDoc(typingDocRef, {
            userId: user.uid,
            displayName: user.displayName || 'Étudiant',
            isTyping: true,
            lastUpdatedAt: serverTimestamp()
          });
        } else {
          await setDoc(typingDocRef, {
            userId: user.uid,
            displayName: user.displayName || 'Étudiant',
            isTyping: false,
            lastUpdatedAt: serverTimestamp()
          });
        }
      } catch (error) {
        console.error("Error updating typing status:", error);
      }
    };

    if (newMessage.length > 0) {
      setTypingStatus(true);

      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      
      typingTimeoutRef.current = setTimeout(() => {
        setTypingStatus(false);
      }, 3000);
    } else {
      setTypingStatus(false);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    }

    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      setTypingStatus(false);
    };
  }, [newMessage, room.id]);

  // Listen for messages
  useEffect(() => {
    if (!room.id) return;

    const q = query(
      collection(db, 'rooms', room.id, 'messages'),
      orderBy('createdAt', 'asc')
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const msgs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Message[];
      setMessages(msgs);
      setLoading(false);
    }, (error) => {
      console.error("Error fetching messages:", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [room.id]);

  // Listen for active calls
  useEffect(() => {
    if (!room.id) return;

    const q = query(
      collection(db, 'rooms', room.id, 'calls'),
      where('status', '==', 'active'),
      orderBy('startedAt', 'desc'),
      limit(1)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      if (!snapshot.empty) {
        const call = { id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as Call;
        setActiveCall(call);
      } else {
        setActiveCall(null);
      }
    });

    return () => unsubscribe();
  }, [room.id]);

  // Listen for read receipts
  useEffect(() => {
    if (!room.id) return;

    const unsubscribe = onSnapshot(collection(db, 'rooms', room.id, 'readReceipts'), (snapshot) => {
      const receipts = snapshot.docs.map(doc => doc.data() as ReadReceipt);
      setReadReceipts(receipts);
    });

    return () => unsubscribe();
  }, [room.id]);

  // Listen for typing indicators
  useEffect(() => {
    if (!room.id) return;

    const unsubscribe = onSnapshot(collection(db, 'rooms', room.id, 'typing'), (snapshot) => {
      const typing = snapshot.docs
        .map(doc => doc.data() as TypingIndicator)
        .filter(t => t.isTyping && t.userId !== auth.currentUser?.uid);
      
      const now = Date.now();
      const activeTyping = typing.filter(t => {
        if (!t.lastUpdatedAt) return true;
        return (now - t.lastUpdatedAt.toMillis()) < 10000;
      });

      setTypingUsers(activeTyping);
    });

    return () => unsubscribe();
  }, [room.id]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, typingUsers]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !auth.currentUser) return;

    const user = auth.currentUser;
    const messageText = newMessage.trim();
    const replyData = replyingTo ? {
      replyToId: replyingTo.id,
      replyToText: replyingTo.text,
      replyToSenderName: replyingTo.senderName
    } : {};
    
    setNewMessage('');
    setReplyingTo(null);

    try {
      await addDoc(collection(db, 'rooms', room.id, 'messages'), {
        roomId: room.id,
        senderUid: user.uid,
        senderName: user.displayName || 'Étudiant Anonyme',
        senderPhoto: user.photoURL || '',
        text: messageText,
        reactions: {},
        ...replyData,
        createdAt: serverTimestamp()
      });

      await updateDoc(doc(db, 'rooms', room.id), {
        lastMessageAt: serverTimestamp()
      });
    } catch (error) {
      console.error("Error sending message:", error);
    }
  };

  const handleReaction = async (messageId: string, emoji: string) => {
    if (!auth.currentUser) return;
    const userId = auth.currentUser.uid;
    const message = messages.find(m => m.id === messageId);
    if (!message) return;

    const currentReactions = message.reactions || {};
    const users = currentReactions[emoji] || [];
    
    let newUsers;
    if (users.includes(userId)) {
      newUsers = users.filter(id => id !== userId);
    } else {
      newUsers = [...users, userId];
    }

    const newReactions = { ...currentReactions };
    if (newUsers.length === 0) {
      delete newReactions[emoji];
    } else {
      newReactions[emoji] = newUsers;
    }

    try {
      await updateDoc(doc(db, 'rooms', room.id, 'messages', messageId), {
        reactions: newReactions
      });
      setActiveEmojiPicker(null);
    } catch (error) {
      console.error("Error updating reaction:", error);
    }
  };

  const startCall = async (type: 'voice' | 'video') => {
    if (!auth.currentUser) return;
    const user = auth.currentUser;
    
    setCallType(type);
    setIsCalling(true);

    // If there's already an active call, we just join it locally
    if (activeCall) return;

    try {
      await addDoc(collection(db, 'rooms', room.id, 'calls'), {
        roomId: room.id,
        type,
        status: 'active',
        startedBy: user.uid,
        startedByName: user.displayName || 'Étudiant',
        startedAt: serverTimestamp()
      });
    } catch (error) {
      console.error("Error starting call:", error);
    }
  };

  const endCall = async () => {
    setIsCalling(false);
    
    // If we started the call, we can end it for everyone (simple logic for now)
    if (activeCall && activeCall.startedBy === auth.currentUser?.uid) {
      try {
        await updateDoc(doc(db, 'rooms', room.id, 'calls', activeCall.id), {
          status: 'ended',
          endedAt: serverTimestamp()
        });
      } catch (error) {
        console.error("Error ending call:", error);
      }
    }
  };

  const getReadBy = (messageCreatedAt: any) => {
    if (!messageCreatedAt) return [];
    const msgTime = messageCreatedAt.toMillis();
    return readReceipts.filter(receipt => {
      if (!receipt.lastReadAt || receipt.userId === auth.currentUser?.uid) return false;
      return receipt.lastReadAt.toMillis() >= msgTime;
    });
  };

  return (
    <div className="flex flex-col h-full bg-white rounded-2xl shadow-sm border border-black/5 overflow-hidden">
      {/* Header */}
      <div className="p-4 border-b border-black/5 flex items-center justify-between bg-white/80 backdrop-blur-md sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600">
            <Hash size={20} />
          </div>
          <div>
            <h2 className="font-semibold text-gray-900">{room.name}</h2>
            <p className="text-xs text-gray-500 truncate max-w-[150px] md:max-w-md">
              {room.description || "Bienvenue dans ce salon de discussion !"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {activeCall ? (
            <button 
              onClick={() => {
                setCallType(activeCall.type);
                setIsCalling(true);
              }}
              className="flex items-center gap-2 px-3 py-1.5 bg-emerald-500 text-white rounded-xl text-xs font-bold animate-pulse hover:bg-emerald-600 transition-colors"
            >
              <Phone size={14} />
              Rejoindre l'appel
            </button>
          ) : (
            <>
              <button 
                onClick={() => startCall('voice')}
                className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all"
                title="Appel vocal"
              >
                <Phone size={20} />
              </button>
              <button 
                onClick={() => startCall('video')}
                className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all"
                title="Appel vidéo"
              >
                <Video size={20} />
              </button>
            </>
          )}
          <button 
            onClick={() => setShowStats(!showStats)}
            className={`p-2 rounded-xl transition-all ${showStats ? 'bg-indigo-100 text-indigo-600' : 'text-gray-400 hover:text-indigo-600 hover:bg-indigo-50'}`}
            title="Statistiques du salon"
          >
            <Info size={20} />
          </button>
        </div>
      </div>

      {/* Notification Banner */}
      <AnimatePresence>
        {notification && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className={`absolute top-16 left-1/2 -translate-x-1/2 z-20 px-4 py-2 rounded-full shadow-lg text-xs font-medium border flex items-center gap-2 ${
              notification.type === 'success' 
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700' 
                : 'bg-indigo-50 border-indigo-200 text-indigo-700'
            }`}
          >
            <div className={`w-2 h-2 rounded-full ${notification.type === 'success' ? 'bg-emerald-500' : 'bg-indigo-500'} animate-pulse`} />
            {notification.message}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Messages */}
      <div 
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-4 space-y-6 bg-[#F8F9FA]"
      >
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-gray-400 space-y-2">
            <div className="p-4 bg-gray-100 rounded-full">
              <Hash size={32} />
            </div>
            <p>Aucun message pour le moment. Soyez le premier à écrire !</p>
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {messages.map((msg) => {
              const isMe = msg.senderUid === auth.currentUser?.uid;
              const readBy = getReadBy(msg.createdAt);
              const reactions = msg.reactions || {};
              
              return (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`flex ${isMe ? 'justify-end' : 'justify-start'} group`}
                >
                  <div className={`flex max-w-[80%] ${isMe ? 'flex-row-reverse' : 'flex-row'} gap-2 relative`}>
                    <div className="flex-shrink-0 mt-1">
                      {msg.senderPhoto ? (
                        <img 
                          src={msg.senderPhoto} 
                          alt={msg.senderName} 
                          className="w-8 h-8 rounded-full border border-black/5"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center text-gray-500">
                          <UserIcon size={14} />
                        </div>
                      )}
                    </div>
                    
                    <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                      {!isMe && (
                        <span className="text-xs font-medium text-gray-600 mb-1 ml-1">
                          {msg.senderName}
                        </span>
                      )}
                      
                      <div className="relative group/msg">
                        {/* Reply Context */}
                        {msg.replyToId && (
                          <div className={`mb-1 p-2 rounded-lg border-l-4 text-xs max-w-full truncate ${
                            isMe 
                              ? 'bg-white/10 border-white/30 text-white/80' 
                              : 'bg-gray-50 border-indigo-300 text-gray-500'
                          }`}>
                            <p className="font-bold mb-0.5">{msg.replyToSenderName}</p>
                            <p className="truncate italic">{msg.replyToText}</p>
                          </div>
                        )}
                        
                        <div className={`px-4 py-2 rounded-2xl text-sm ${
                          isMe 
                            ? 'bg-indigo-600 text-white rounded-tr-none shadow-sm' 
                            : 'bg-white text-gray-800 rounded-tl-none border border-black/5 shadow-sm'
                        }`}>
                          {msg.text}
                        </div>

                        {/* Message Actions */}
                        <div className={`absolute top-0 ${isMe ? '-left-16' : '-right-16'} opacity-0 group-hover/msg:opacity-100 transition-opacity flex gap-1`}>
                          <button 
                            onClick={() => setReplyingTo(msg)}
                            className="p-1.5 bg-white rounded-full border border-black/5 shadow-sm text-gray-400 hover:text-indigo-600 transition-colors"
                            title="Répondre"
                          >
                            <Reply size={14} />
                          </button>
                          <button 
                            onClick={() => setActiveEmojiPicker(activeEmojiPicker === msg.id ? null : msg.id)}
                            className="p-1.5 bg-white rounded-full border border-black/5 shadow-sm text-gray-400 hover:text-indigo-600 transition-colors"
                            title="Réagir"
                          >
                            <Smile size={14} />
                          </button>
                        </div>

                        {/* Emoji Picker */}
                        <AnimatePresence>
                          {activeEmojiPicker === msg.id && (
                            <motion.div
                              initial={{ opacity: 0, scale: 0.8 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.8 }}
                              className={`absolute bottom-full mb-2 ${isMe ? 'right-0' : 'left-0'} z-20 bg-white rounded-full shadow-xl border border-black/5 p-1 flex gap-1`}
                            >
                              {COMMON_EMOJIS.map(emoji => (
                                <button
                                  key={emoji}
                                  onClick={() => handleReaction(msg.id, emoji)}
                                  className="w-8 h-8 flex items-center justify-center hover:bg-gray-100 rounded-full transition-colors text-lg"
                                >
                                  {emoji}
                                </button>
                              ))}
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>

                      {/* Display Reactions */}
                      {Object.keys(reactions).length > 0 && (
                        <div className={`flex flex-wrap gap-1 mt-1 ${isMe ? 'justify-end' : 'justify-start'}`}>
                          {Object.entries(reactions).map(([emoji, userIds]) => {
                            const hasReacted = userIds.includes(auth.currentUser?.uid || '');
                            return (
                              <button
                                key={emoji}
                                onClick={() => handleReaction(msg.id, emoji)}
                                className={`flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] border transition-all ${
                                  hasReacted 
                                    ? 'bg-indigo-50 border-indigo-200 text-indigo-600' 
                                    : 'bg-white border-black/5 text-gray-500 hover:border-gray-300'
                                }`}
                              >
                                <span>{emoji}</span>
                                <span className="font-bold">{userIds.length}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                      
                      <div className={`flex items-center gap-1.5 mt-1 px-1 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
                        <span className="text-[10px] text-gray-400">
                          {msg.createdAt ? format(msg.createdAt.toDate(), 'HH:mm') : '...'}
                        </span>
                        
                        {isMe && (
                          <div className="flex items-center">
                            {readBy.length > 0 ? (
                              <div className="flex items-center gap-1">
                                <CheckCheck size={12} className="text-indigo-500" />
                                <div className="flex -space-x-1.5 overflow-hidden">
                                  {readBy.slice(0, 3).map((receipt) => (
                                    <div 
                                      key={receipt.userId}
                                      className="inline-block h-3 w-3 rounded-full ring-1 ring-white bg-gray-200 overflow-hidden"
                                      title={`Vu par ${receipt.displayName}`}
                                    >
                                      {receipt.photoURL ? (
                                        <img src={receipt.photoURL} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                                      ) : (
                                        <div className="h-full w-full flex items-center justify-center bg-indigo-100 text-[6px] text-indigo-600">
                                          {receipt.displayName?.charAt(0)}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                  {readBy.length > 3 && (
                                    <div className="flex items-center justify-center h-3 w-3 rounded-full ring-1 ring-white bg-gray-100 text-[6px] text-gray-500">
                                      +{readBy.length - 3}
                                    </div>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <CheckCheck size={12} className="text-gray-300" />
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        )}

        {/* Typing Indicator */}
        <AnimatePresence>
          {typingUsers.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="flex items-center gap-2 text-xs text-gray-500 ml-10 italic"
            >
              <div className="flex gap-1">
                <span className="w-1 h-1 bg-gray-400 rounded-full animate-bounce" />
                <span className="w-1 h-1 bg-gray-400 rounded-full animate-bounce [animation-delay:0.2s]" />
                <span className="w-1 h-1 bg-gray-400 rounded-full animate-bounce [animation-delay:0.4s]" />
              </div>
              <span>
                {typingUsers.length === 1 
                  ? `${typingUsers[0].displayName} est en train d'écrire...`
                  : `${typingUsers.length} personnes sont en train d'écrire...`}
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Input */}
      <form onSubmit={handleSendMessage} className="p-4 bg-white border-t border-black/5">
        <AnimatePresence>
          {replyingTo && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-2 p-3 bg-indigo-50 rounded-xl border border-indigo-100 flex items-center justify-between"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 bg-indigo-100 text-indigo-600 rounded-lg">
                  <Reply size={16} />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider">Réponse à {replyingTo.senderName}</p>
                  <p className="text-sm text-indigo-700 truncate">{replyingTo.text}</p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setReplyingTo(null)}
                className="p-1 text-indigo-400 hover:text-indigo-600 hover:bg-indigo-100 rounded-full transition-colors"
              >
                <X size={18} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        <div className="relative flex items-center">
          <input
            type="text"
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            placeholder={replyingTo ? "Écrivez votre réponse..." : "Écrivez votre message..."}
            className="w-full pl-4 pr-12 py-3 bg-gray-100 border-none rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:bg-white transition-all outline-none text-sm"
          />
          <button
            type="submit"
            disabled={!newMessage.trim()}
            className="absolute right-2 p-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:hover:bg-indigo-600 transition-colors"
          >
            <Send size={18} />
          </button>
        </div>
      </form>

      {/* Call Overlay */}
      <AnimatePresence>
        {isCalling && (
          <CallOverlay 
            roomId={room.id}
            roomName={room.name}
            callType={callType}
            onClose={endCall}
          />
        )}
      </AnimatePresence>

      {/* Stats Sidebar Overlay */}
      <AnimatePresence>
        {showStats && (
          <>
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowStats(false)}
              className="absolute inset-0 bg-black/20 backdrop-blur-sm z-30"
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="absolute top-0 right-0 h-full w-80 bg-white shadow-2xl z-40 border-l border-black/5 flex flex-col"
            >
              <div className="p-6 border-b border-black/5 flex items-center justify-between">
                <h3 className="font-bold text-gray-900 flex items-center gap-2">
                  <Info size={18} className="text-indigo-600" />
                  À propos du salon
                </h3>
                <button 
                  onClick={() => setShowStats(false)}
                  className="p-2 hover:bg-gray-100 rounded-full transition-colors text-gray-400"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-8">
                {/* Room Info */}
                <div className="space-y-4">
                  <div className="w-16 h-16 rounded-2xl bg-indigo-100 flex items-center justify-center text-indigo-600 mx-auto">
                    <Hash size={32} />
                  </div>
                  <div className="text-center">
                    <h4 className="text-lg font-bold text-gray-900">{room.name}</h4>
                    <p className="text-sm text-gray-500 mt-1">{room.description || "Aucune description fournie."}</p>
                  </div>
                </div>

                {/* Stats Grid */}
                <div className="grid grid-cols-1 gap-4">
                  <div className="p-4 bg-gray-50 rounded-2xl border border-black/5 flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
                      <MessageSquare size={20} />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Total Messages</p>
                      <p className="text-lg font-bold text-gray-900">{messages.length}</p>
                    </div>
                  </div>

                  <div className="p-4 bg-gray-50 rounded-2xl border border-black/5 flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center">
                      <Users size={20} />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Participants Actifs</p>
                      <p className="text-lg font-bold text-gray-900">{readReceipts.length}</p>
                    </div>
                  </div>

                  <div className="p-4 bg-gray-50 rounded-2xl border border-black/5 flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center">
                      <Calendar size={20} />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Créé le</p>
                      <p className="text-sm font-bold text-gray-900">
                        {room.createdAt ? format(room.createdAt.toDate(), 'dd MMMM yyyy', { locale: fr }) : '...'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Participants List */}
                <div className="space-y-4">
                  <h5 className="text-xs font-bold text-gray-400 uppercase tracking-wider">Membres récents</h5>
                  <div className="space-y-3">
                    {readReceipts.slice(0, 10).map((receipt) => (
                      <div key={receipt.userId} className="flex items-center gap-3">
                        {receipt.photoURL ? (
                          <img src={receipt.photoURL} alt="" className="w-8 h-8 rounded-full border border-black/5" referrerPolicy="no-referrer" />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center text-xs font-bold">
                            {receipt.displayName?.charAt(0)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-gray-900 truncate">{receipt.displayName}</p>
                          <p className="text-[10px] text-gray-400">Dernière activité: {receipt.lastReadAt ? format(receipt.lastReadAt.toDate(), 'HH:mm') : '...'}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

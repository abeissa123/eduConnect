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
  limit,
  getDocs,
  getDocFromServer
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, uploadBytesResumable } from 'firebase/storage';
import { db, auth, storage } from '../firebase';
import { handleFirestoreError, OperationType } from '../utils/firestoreErrors';

import { Message, ChatRoom, DirectChat, ReadReceipt, TypingIndicator, Call } from '../types';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Send, Hash, User as UserIcon, CheckCheck, Smile, MoreHorizontal, Video, Phone, PhoneOff, Loader2, Reply, X, Info, MessageSquare, Users, Calendar, Edit, Trash2, Mic, Square, Play, Pause, Volume2, Paperclip, File, Image as ImageIcon, Download, ExternalLink, ArrowLeft } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import CallOverlay from './CallOverlay';

interface ChatRoomProps {
  room: ChatRoom | DirectChat;
}

const COMMON_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '👏', '✅'];

function VoiceMessagePlayer({ audioUrl, isMe }: { audioUrl: string, isMe: boolean }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);

  const togglePlay = () => {
    if (audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
      } else {
        audioRef.current.play();
      }
      setIsPlaying(!isPlaying);
    }
  };

  const onTimeUpdate = () => {
    if (audioRef.current) {
      const current = audioRef.current.currentTime;
      const total = audioRef.current.duration;
      if (total) {
        setProgress((current / total) * 100);
      }
    }
  };

  const onLoadedMetadata = () => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration);
    }
  };

  const onEnded = () => {
    setIsPlaying(false);
    setProgress(0);
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (progressBarRef.current && audioRef.current && duration) {
      const rect = progressBarRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const percentage = Math.max(0, Math.min(1, x / rect.width));
      audioRef.current.currentTime = percentage * duration;
      setProgress(percentage * 100);
    }
  };

  const formatTime = (time: number) => {
    const mins = Math.floor(time / 60);
    const secs = Math.floor(time % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className={`flex items-center gap-3 p-2 rounded-xl min-w-[220px] ${isMe ? 'bg-indigo-500/30' : 'bg-gray-100'}`}>
      <button 
        onClick={togglePlay}
        className={`w-10 h-10 rounded-full flex items-center justify-center transition-all flex-shrink-0 shadow-sm ${
          isMe ? 'bg-white text-indigo-600 hover:scale-105' : 'bg-indigo-600 text-white hover:scale-105'
        }`}
      >
        {isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
      </button>
      
      <div className="flex-1 flex flex-col gap-1.5">
        <div 
          ref={progressBarRef}
          onClick={handleSeek}
          className="h-3 w-full flex items-center cursor-pointer group/progress"
        >
          <div className="h-1.5 w-full bg-black/10 rounded-full overflow-hidden relative">
            <div 
              className={`h-full transition-all duration-100 ${isMe ? 'bg-white' : 'bg-indigo-600'}`}
              style={{ width: `${progress}%` }}
            />
            {/* Handle */}
            <div 
              className={`absolute top-1/2 -translate-y-1/2 w-3 h-3 rounded-full shadow-md transition-transform group-hover/progress:scale-125 ${
                isMe ? 'bg-white' : 'bg-indigo-600'
              }`}
              style={{ left: `calc(${progress}% - 6px)` }}
            />
          </div>
        </div>
        <div className="flex justify-between items-center px-0.5">
          <span className={`text-[10px] font-bold ${isMe ? 'text-indigo-100' : 'text-gray-500'}`}>
            {formatTime(audioRef.current?.currentTime || 0)}
          </span>
          <span className={`text-[10px] font-bold ${isMe ? 'text-indigo-100' : 'text-gray-500'}`}>
            {formatTime(duration)}
          </span>
        </div>
      </div>
      
      <audio 
        ref={audioRef} 
        src={audioUrl} 
        onTimeUpdate={onTimeUpdate} 
        onLoadedMetadata={onLoadedMetadata}
        onEnded={onEnded}
        className="hidden"
      />
    </div>
  );
}

export default function ChatRoomComponent({ room }: ChatRoomProps) {
  const isDirect = !('name' in room);
  const collectionName = isDirect ? 'direct_chats' : 'rooms';
  const roomName = isDirect ? (room as DirectChat).otherUser?.displayName || 'Discussion' : (room as ChatRoom).name;
  const roomDesc = isDirect ? 'Conversation privée' : (room as ChatRoom).description;

  const [messages, setMessages] = useState<Message[]>([]);
  const [readReceipts, setReadReceipts] = useState<ReadReceipt[]>([]);
  const [typingUsers, setTypingUsers] = useState<TypingIndicator[]>([]);
  const [activeCall, setActiveCall] = useState<Call | null>(null);
  const [notification, setNotification] = useState<{ message: string, type: 'info' | 'success' } | null>(null);
  const [isCalling, setIsCalling] = useState(false);
  const [callType, setCallType] = useState<'voice' | 'video'>('video');
  const [newMessage, setNewMessage] = useState('');
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [deletingMessage, setDeletingMessage] = useState<Message | null>(null);
  const [contextMenu, setContextMenu] = useState<{ messageId: string, x: number, y: number } | null>(null);
  const [showStats, setShowStats] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeEmojiPicker, setActiveEmojiPicker] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const prevCallRef = useRef<Call | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reportError = (error: any, operation: OperationType, path: string) => {
    try {
      handleFirestoreError(error, operation, path);
    } catch (e: any) {
      try {
        const errInfo = JSON.parse(e.message);
        setNotification({ message: errInfo.userMessage, type: 'info' });
      } catch (parseError) {
        setNotification({ message: "Une erreur est survenue lors de l'opération.", type: 'info' });
      }
      // Re-throw for system diagnostics
      throw e;
    }
  };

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
        await setDoc(doc(db, collectionName, room.id, 'readReceipts', user.uid), {
          userId: user.uid,
          displayName: user.displayName,
          photoURL: user.photoURL,
          lastReadAt: serverTimestamp()
        });
      } catch (error) {
        // Silent error for background operations, but still report to system
        if (error instanceof Error && (error.message.includes('permission') || error.message.includes('insufficient'))) {
          handleFirestoreError(error, OperationType.WRITE, `${collectionName}/${room.id}/readReceipts/${user.uid}`);
        }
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
    const typingDocRef = doc(db, collectionName, room.id, 'typing', user.uid);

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
        // Silent error for background operations, but still report to system
        if (error instanceof Error && (error.message.includes('permission') || error.message.includes('insufficient'))) {
          handleFirestoreError(error, OperationType.WRITE, `${collectionName}/${room.id}/typing/${user.uid}`);
        }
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
      collection(db, collectionName, room.id, 'messages'),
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
      if (error instanceof Error && error.message.includes('permission')) {
        handleFirestoreError(error, OperationType.GET, `${collectionName}/${room.id}/messages`);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [room.id]);

  // Listen for active calls
  useEffect(() => {
    if (!room.id) return;

    const q = query(
      collection(db, collectionName, room.id, 'calls'),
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
    }, (error) => {
      console.error("Error fetching calls:", error);
      if (error instanceof Error && error.message.includes('permission')) {
        handleFirestoreError(error, OperationType.GET, `${collectionName}/${room.id}/calls`);
      }
    });

    return () => unsubscribe();
  }, [room.id]);

  // Listen for read receipts
  useEffect(() => {
    if (!room.id) return;

    const unsubscribe = onSnapshot(collection(db, collectionName, room.id, 'readReceipts'), (snapshot) => {
      const receipts = snapshot.docs.map(doc => doc.data() as ReadReceipt);
      setReadReceipts(receipts);
    }, (error) => {
      console.error("Error fetching read receipts:", error);
      if (error instanceof Error && error.message.includes('permission')) {
        handleFirestoreError(error, OperationType.GET, `${collectionName}/${room.id}/readReceipts`);
      }
    });

    return () => unsubscribe();
  }, [room.id]);

  // Listen for typing indicators
  useEffect(() => {
    if (!room.id) return;

    const unsubscribe = onSnapshot(collection(db, collectionName, room.id, 'typing'), (snapshot) => {
      const typing = snapshot.docs
        .map(doc => doc.data() as TypingIndicator)
        .filter(t => t.isTyping && t.userId !== auth.currentUser?.uid);
      
      const now = Date.now();
      const activeTyping = typing.filter(t => {
        if (!t.lastUpdatedAt) return true;
        return (now - t.lastUpdatedAt.toMillis()) < 10000;
      });

      setTypingUsers(activeTyping);
    }, (error) => {
      console.error("Error fetching typing status:", error);
      if (error instanceof Error && error.message.includes('permission')) {
        handleFirestoreError(error, OperationType.GET, `${collectionName}/${room.id}/typing`);
      }
    });

    return () => unsubscribe();
  }, [room.id]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, typingUsers]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !auth.currentUser) return;

    // Limit file size to 10MB
    if (file.size > 10 * 1024 * 1024) {
      setNotification({ message: "Le fichier est trop volumineux (max 10 Mo).", type: 'info' });
      return;
    }

    setPreviewFile(file);
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setPreviewUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
    } else {
      setPreviewUrl(null);
    }
  };

  const cancelUpload = () => {
    setPreviewFile(null);
    setPreviewUrl(null);
    setUploadProgress(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const confirmFileUpload = async () => {
    if (!previewFile || !auth.currentUser) return;

    const file = previewFile;
    setIsUploading(true);
    setUploadProgress(0);

    try {
      const fileId = Math.random().toString(36).substring(7);
      const fileName = `${fileId}_${file.name}`;
      const storageRef = ref(storage, `${collectionName}/${room.id}/files/${fileName}`);
      
      const uploadTask = uploadBytesResumable(storageRef, file);
      const caption = newMessage.trim();
      setNewMessage('');

      return new Promise<void>((resolve, reject) => {
        uploadTask.on('state_changed', 
          (snapshot) => {
            const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
            setUploadProgress(progress);
          }, 
          (error) => {
            reportError(error, OperationType.WRITE, `${collectionName}/${room.id}/messages (upload)`);
            setIsUploading(false);
            reject(error);
          }, 
          async () => {
            const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
            const isImage = file.type.startsWith('image/');
            
            await addDoc(collection(db, `${collectionName}/${room.id}/messages`), {
              roomId: room.id,
              senderUid: auth.currentUser!.uid,
              senderName: auth.currentUser!.displayName || 'Étudiant',
              senderPhoto: auth.currentUser!.photoURL,
              text: caption || (isImage ? `Image: ${file.name}` : `Fichier: ${file.name}`),
              fileUrl: downloadURL,
              fileName: file.name,
              fileSize: file.size,
              fileType: file.type,
              type: isImage ? 'image' : 'file',
              createdAt: serverTimestamp()
            });

            await updateDoc(doc(db, collectionName, room.id), {
              lastMessageAt: serverTimestamp(),
              ...(isDirect ? { lastMessageText: caption || (isImage ? 'Image' : 'Fichier') } : {})
            });

            setIsUploading(false);
            cancelUpload();
            resolve();
          }
        );
      });

    } catch (error) {
      reportError(error, OperationType.WRITE, `${collectionName}/${room.id}/messages (upload)`);
      setIsUploading(false);
    }
  };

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
      const messageDoc = await addDoc(collection(db, collectionName, room.id, 'messages'), {
        roomId: room.id,
        senderUid: user.uid,
        senderName: user.displayName || 'Étudiant Anonyme',
        senderPhoto: user.photoURL || '',
        text: messageText,
        type: 'text',
        reactions: {},
        ...replyData,
        createdAt: serverTimestamp()
      });

      await updateDoc(doc(db, collectionName, room.id), {
        lastMessageAt: serverTimestamp(),
        ...(isDirect ? { lastMessageText: messageText } : {})
      });

      // Send push notifications to other users
      sendPushNotifications(messageText, user.displayName || 'Étudiant');
    } catch (error) {
      reportError(error, OperationType.WRITE, `${collectionName}/${room.id}/messages`);
    }
  };

  const sendPushNotifications = async (text: string, senderName: string) => {
    try {
      // Fetch users who have FCM tokens
      let targetUserIds: string[] = [];
      
      if (isDirect) {
        targetUserIds = (room as DirectChat).participants.filter(id => id !== auth.currentUser?.uid);
      } else {
        // For rooms, we notify everyone for now
        const usersSnapshot = await getDocs(collection(db, 'users'));
        targetUserIds = usersSnapshot.docs.map(doc => doc.id).filter(id => id !== auth.currentUser?.uid);
      }

      const tokens: string[] = [];
      for (const userId of targetUserIds) {
        const userDoc = await getDocFromServer(doc(db, 'users', userId));
        if (userDoc.exists()) {
          const userData = userDoc.data();
          if (userData.fcmTokens) {
            tokens.push(...userData.fcmTokens);
          }
        }
      }

      if (tokens.length === 0) return;

      // Call our backend API to send notifications
      for (const token of tokens.slice(0, 5)) {
        await fetch('/api/send-notification', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token,
            title: isDirect ? `Nouveau message de ${senderName}` : `Nouveau message dans #${roomName}`,
            body: `${senderName}: ${text.substring(0, 100)}${text.length > 100 ? '...' : ''}`,
            data: { roomId: room.id, isDirect: String(isDirect) }
          })
        });
      }
    } catch (error) {
      console.error("Error sending push notifications:", error);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (audioBlob.size > 1024 * 1024) {
          setNotification({ message: "Le message vocal est trop long (max 1MB).", type: 'info' });
          return;
        }
        
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64Audio = reader.result as string;
          await sendVoiceMessage(base64Audio);
        };
        
        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingDuration(0);
      recordingIntervalRef.current = setInterval(() => {
        setRecordingDuration(prev => prev + 1);
      }, 1000);
    } catch (error) {
      console.error("Error accessing microphone:", error);
      setNotification({ message: "Erreur d'accès au microphone.", type: 'info' });
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
      mediaRecorderRef.current.stream.getTracks().forEach(track => track.stop());
    }
  };

  const sendVoiceMessage = async (audioUrl: string) => {
    if (!auth.currentUser) return;
    const user = auth.currentUser;
    
    try {
      await addDoc(collection(db, collectionName, room.id, 'messages'), {
        roomId: room.id,
        senderUid: user.uid,
        senderName: user.displayName || 'Étudiant Anonyme',
        senderPhoto: user.photoURL || '',
        text: 'Message vocal',
        audioUrl,
        type: 'voice',
        reactions: {},
        createdAt: serverTimestamp()
      });

      await updateDoc(doc(db, collectionName, room.id), {
        lastMessageAt: serverTimestamp(),
        ...(isDirect ? { lastMessageText: 'Message vocal' } : {})
      });

      sendPushNotifications("Message vocal", user.displayName || 'Étudiant');
    } catch (error) {
      reportError(error, OperationType.WRITE, `${collectionName}/${room.id}/messages (voice)`);
    }
  };

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleEditMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMessage || !newMessage.trim() || !auth.currentUser) return;

    const messageText = newMessage.trim();
    setNewMessage('');
    setEditingMessage(null);

    try {
      await updateDoc(doc(db, collectionName, room.id, 'messages', editingMessage.id), {
        text: messageText,
        editedAt: serverTimestamp()
      });
    } catch (error) {
      reportError(error, OperationType.UPDATE, `${collectionName}/${room.id}/messages/${editingMessage.id}`);
    }
  };

  const handleDeleteMessage = async () => {
    if (!deletingMessage || !auth.currentUser) return;

    try {
      await deleteDoc(doc(db, collectionName, room.id, 'messages', deletingMessage.id));
      setDeletingMessage(null);
    } catch (error) {
      reportError(error, OperationType.DELETE, `${collectionName}/${room.id}/messages/${deletingMessage.id}`);
    }
  };

  const handleContextMenu = (e: React.MouseEvent, messageId: string) => {
    e.preventDefault();
    setContextMenu({
      messageId,
      x: e.clientX,
      y: e.clientY
    });
  };

  useEffect(() => {
    const handleClickOutside = () => setContextMenu(null);
    window.addEventListener('click', handleClickOutside);
    return () => window.removeEventListener('click', handleClickOutside);
  }, []);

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
      await updateDoc(doc(db, collectionName, room.id, 'messages', messageId), {
        reactions: newReactions
      });
      setActiveEmojiPicker(null);
    } catch (error) {
      reportError(error, OperationType.UPDATE, `${collectionName}/${room.id}/messages/${messageId} (reaction)`);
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
      await addDoc(collection(db, collectionName, room.id, 'calls'), {
        roomId: room.id,
        type,
        status: 'active',
        startedBy: user.uid,
        startedByName: user.displayName || 'Étudiant',
        startedAt: serverTimestamp()
      });
    } catch (error) {
      reportError(error, OperationType.CREATE, `${collectionName}/${room.id}/calls`);
    }
  };

  const endCall = async () => {
    setIsCalling(false);
    
    // If we started the call, we can end it for everyone (simple logic for now)
    if (activeCall && activeCall.startedBy === auth.currentUser?.uid) {
      try {
        await updateDoc(doc(db, collectionName, room.id, 'calls', activeCall.id), {
          status: 'ended',
          endedAt: serverTimestamp()
        });
      } catch (error) {
        reportError(error, OperationType.UPDATE, `${collectionName}/${room.id}/calls/${activeCall.id}`);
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
          <div className={`w-10 h-10 rounded-full flex items-center justify-center ${isDirect ? 'bg-emerald-100 text-emerald-600' : 'bg-indigo-100 text-indigo-600'}`}>
            {isDirect && (room as DirectChat).otherUser?.photoURL ? (
              <img 
                src={(room as DirectChat).otherUser?.photoURL} 
                alt="" 
                className="w-full h-full rounded-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              isDirect ? <UserIcon size={20} /> : <Hash size={20} />
            )}
          </div>
          <div>
            <h2 className="font-semibold text-gray-900">{roomName}</h2>
            <p className="text-xs text-gray-500 truncate max-w-[150px] md:max-w-md">
              {roomDesc || "Bienvenue dans ce salon de discussion !"}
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
        className="flex-1 overflow-y-auto p-6 space-y-8 scroll-smooth bg-slate-50/30"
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
                      
                      <div 
                        className="relative group/msg"
                        onContextMenu={(e) => handleContextMenu(e, msg.id)}
                      >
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
                          {msg.type === 'voice' && msg.audioUrl ? (
                            <div className="flex flex-col gap-1">
                              <VoiceMessagePlayer audioUrl={msg.audioUrl} isMe={isMe} />
                              <span className={`text-[10px] italic opacity-70 ${isMe ? 'text-right' : 'text-left'}`}>
                                Message vocal
                              </span>
                            </div>
                          ) : msg.type === 'image' && msg.fileUrl ? (
                            <div className="flex flex-col gap-2 max-w-sm">
                              <a href={msg.fileUrl} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg border border-black/5">
                                <img 
                                  src={msg.fileUrl} 
                                  alt={msg.fileName} 
                                  className="w-full h-auto max-h-[300px] object-cover hover:scale-105 transition-transform duration-500"
                                  referrerPolicy="no-referrer"
                                />
                              </a>
                              <div className="flex items-center justify-between gap-4">
                                <span className="text-xs truncate opacity-80">{msg.fileName}</span>
                                <a href={msg.fileUrl} download={msg.fileName} className="p-1 hover:bg-black/10 rounded-full transition-colors">
                                  <Download size={14} />
                                </a>
                              </div>
                            </div>
                          ) : msg.type === 'file' && msg.fileUrl ? (
                            <div className="flex items-center gap-3 p-1">
                              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${isMe ? 'bg-white/20' : 'bg-indigo-50 text-indigo-600'}`}>
                                <File size={20} />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="font-medium truncate">{msg.fileName}</p>
                                <p className="text-[10px] opacity-70">
                                  {(msg.fileSize || 0) > 1024 * 1024 
                                    ? `${((msg.fileSize || 0) / (1024 * 1024)).toFixed(1)} Mo` 
                                    : `${Math.round((msg.fileSize || 0) / 1024)} Ko`}
                                </p>
                              </div>
                              <a 
                                href={msg.fileUrl} 
                                target="_blank" 
                                rel="noopener noreferrer"
                                className={`p-2 rounded-full transition-colors ${isMe ? 'hover:bg-white/20' : 'hover:bg-gray-100'}`}
                              >
                                <ExternalLink size={16} />
                              </a>
                            </div>
                          ) : (
                            msg.text
                          )}
                        </div>

                        {/* Message Actions */}
                        <div className={`absolute top-0 ${isMe ? '-left-24' : '-right-24'} opacity-0 group-hover/msg:opacity-100 transition-opacity flex gap-1`}>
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
                          <button 
                            onClick={(e) => handleContextMenu(e as any, msg.id)}
                            className="p-1.5 bg-white rounded-full border border-black/5 shadow-sm text-gray-400 hover:text-indigo-600 transition-colors"
                            title="Plus"
                          >
                            <MoreHorizontal size={14} />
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
                          {msg.editedAt && <span className="ml-1 italic font-medium">(modifié)</span>}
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
      <form 
        onSubmit={(e) => {
          e.preventDefault();
          if (editingMessage) handleEditMessage(e);
          else if (previewFile) confirmFileUpload();
          else handleSendMessage(e);
        }} 
        className="p-4 bg-white border-t border-black/5"
      >
        <input 
          type="file" 
          ref={fileInputRef} 
          onChange={handleFileSelect} 
          className="hidden" 
          accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
        />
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
          {editingMessage && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-2 p-3 bg-orange-50 rounded-xl border border-orange-100 flex items-center justify-between"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 bg-orange-100 text-orange-600 rounded-lg">
                  <Edit size={16} />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold text-orange-400 uppercase tracking-wider">Modification du message</p>
                  <p className="text-sm text-orange-700 truncate">{editingMessage.text}</p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => {
                  setEditingMessage(null);
                  setNewMessage('');
                }}
                className="p-1 text-orange-400 hover:text-orange-600 hover:bg-orange-100 rounded-full transition-colors"
              >
                <X size={18} />
              </button>
            </motion.div>
          )}
          {previewFile && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-2 p-3 bg-indigo-50 rounded-xl border border-indigo-100"
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-2 bg-indigo-100 text-indigo-600 rounded-lg">
                    {previewFile.type.startsWith('image/') ? <ImageIcon size={16} /> : <File size={16} />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider">
                      {isUploading ? 'Téléchargement en cours...' : 'Aperçu du fichier'}
                    </p>
                    <p className="text-sm text-indigo-700 truncate">{previewFile.name}</p>
                  </div>
                </div>
                {!isUploading && (
                  <button 
                    type="button"
                    onClick={cancelUpload}
                    className="p-1 text-indigo-400 hover:text-indigo-600 hover:bg-indigo-100 rounded-full transition-colors"
                  >
                    <X size={18} />
                  </button>
                )}
              </div>

              {previewUrl && (
                <div className="mb-3 relative rounded-lg overflow-hidden border border-indigo-200 bg-white">
                  <img src={previewUrl} alt="Preview" className="max-h-48 w-full object-contain" />
                </div>
              )}

              {isUploading ? (
                <div className="space-y-2">
                  <div className="h-2 w-full bg-indigo-100 rounded-full overflow-hidden">
                    <motion.div 
                      className="h-full bg-indigo-600"
                      initial={{ width: 0 }}
                      animate={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-indigo-500 text-right font-medium">{Math.round(uploadProgress)}%</p>
                </div>
              ) : (
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={cancelUpload}
                    className="px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={confirmFileUpload}
                    className="px-3 py-1.5 text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg transition-colors shadow-sm"
                  >
                    Envoyer le fichier
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
        <div className="relative flex items-center gap-2">
          {isRecording ? (
            <div className="flex-1 flex items-center gap-3 bg-red-50 px-4 py-2 rounded-xl border border-red-100">
              <div className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
              <span className="text-sm font-bold text-red-600 font-mono">{formatDuration(recordingDuration)}</span>
              <span className="text-xs text-red-400 animate-pulse">Enregistrement en cours...</span>
              <div className="flex-1" />
              <button
                type="button"
                onClick={cancelRecording}
                className="p-2 text-red-400 hover:text-red-600 hover:bg-red-100 rounded-lg transition-colors"
                title="Annuler"
              >
                <Trash2 size={18} />
              </button>
              <button
                type="button"
                onClick={stopRecording}
                className="p-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors shadow-lg shadow-red-100"
                title="Envoyer"
              >
                <Square size={18} />
              </button>
            </div>
          ) : (
            <>
              <div className="flex-1 relative">
                <input
                  type="text"
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder={editingMessage ? "Modifiez votre message..." : replyingTo ? "Écrivez votre réponse..." : previewFile ? "Ajouter une légende..." : "Écrivez votre message..."}
                  disabled={isUploading}
                  className="w-full pl-4 pr-24 py-3 bg-gray-100 border-none rounded-xl focus:ring-2 focus:ring-indigo-500/20 focus:bg-white transition-all outline-none text-sm disabled:opacity-50"
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploading}
                    className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors disabled:opacity-50"
                    title="Joindre un fichier"
                  >
                    {isUploading ? <Loader2 size={18} className="animate-spin" /> : <Paperclip size={18} />}
                  </button>
                  <button
                    type="button"
                    onClick={startRecording}
                    disabled={isUploading}
                    className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors disabled:opacity-50"
                    title="Message vocal"
                  >
                    <Mic size={18} />
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={(!newMessage.trim() && !previewFile) || isUploading}
                className="p-3 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50 disabled:hover:bg-indigo-600 transition-all shadow-lg shadow-indigo-100 active:scale-95"
              >
                {editingMessage ? <CheckCheck size={18} /> : previewFile ? <Send size={18} /> : <Send size={18} />}
              </button>
            </>
          )}
        </div>
      </form>

      {/* Call Overlay */}
      <AnimatePresence>
        {isCalling && (
          <CallOverlay 
            roomId={room.id}
            roomName={roomName}
            callType={callType}
            isOrganizer={activeCall?.startedBy === auth.currentUser?.uid}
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
                    <h4 className="text-lg font-bold text-gray-900">{roomName}</h4>
                    <p className="text-sm text-gray-500 mt-1">{roomDesc || "Aucune description fournie."}</p>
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

      {/* Message Context Menu */}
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
              onClick={() => {
                const msg = messages.find(m => m.id === contextMenu.messageId);
                if (msg) setReplyingTo(msg);
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-indigo-50 hover:text-indigo-600 rounded-lg transition-colors"
            >
              <Reply size={16} />
              Répondre
            </button>
            {messages.find(m => m.id === contextMenu.messageId)?.senderUid === auth.currentUser?.uid && (
              <>
                <button
                  onClick={() => {
                    const msg = messages.find(m => m.id === contextMenu.messageId);
                    if (msg) {
                      setEditingMessage(msg);
                      setNewMessage(msg.text);
                    }
                    setContextMenu(null);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-gray-700 hover:bg-orange-50 hover:text-orange-600 rounded-lg transition-colors"
                >
                  <Edit size={16} />
                  Modifier
                </button>
                <button
                  onClick={() => {
                    const msg = messages.find(m => m.id === contextMenu.messageId);
                    if (msg) setDeletingMessage(msg);
                    setContextMenu(null);
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                >
                  <Trash2 size={16} />
                  Supprimer
                </button>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deletingMessage && (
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
              <h3 className="text-lg font-bold text-gray-900 text-center mb-2">Supprimer le message ?</h3>
              <p className="text-sm text-gray-500 text-center mb-6">
                Cette action est irréversible. Le message sera définitivement supprimé pour tout le monde.
              </p>
              <div className="flex gap-3">
                <button
                  onClick={() => setDeletingMessage(null)}
                  className="flex-1 px-4 py-2 text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl font-medium transition-colors"
                >
                  Annuler
                </button>
                <button
                  onClick={handleDeleteMessage}
                  className="flex-1 px-4 py-2 text-white bg-red-600 hover:bg-red-700 rounded-xl font-medium shadow-lg shadow-red-100 transition-all"
                >
                  Supprimer
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

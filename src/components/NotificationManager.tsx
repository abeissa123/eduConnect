import { useEffect, useState } from 'react';
import { getToken, onMessage } from 'firebase/messaging';
import { doc, setDoc, arrayUnion } from 'firebase/firestore';
import { messaging, auth, db } from '../firebase';
import { toast } from 'sonner';
import { Bell, BellOff } from 'lucide-react';

export default function NotificationManager({ inline = false }: { inline?: boolean }) {
  const [permission, setPermission] = useState<NotificationPermission>(Notification.permission);
  const [isSupported, setIsSupported] = useState(true);

  useEffect(() => {
    if (!('Notification' in window)) {
      setIsSupported(false);
      return;
    }

    // Listen for foreground messages
    const unsubscribe = onMessage(messaging, (payload) => {
      console.log('Foreground message received:', payload);
      toast(payload.notification?.title || 'Nouveau message', {
        description: payload.notification?.body,
        icon: <Bell className="text-indigo-600" size={16} />,
      });
    });

    return () => unsubscribe();
  }, []);

  const requestPermission = async () => {
    if (!isSupported) return;

    try {
      const status = await Notification.requestPermission();
      setPermission(status);

      if (status === 'granted') {
        const vapidKey = import.meta.env.VITE_FCM_VAPID_KEY;
        if (!vapidKey) {
          console.warn('VITE_FCM_VAPID_KEY is not defined in environment variables.');
          toast.error("Configuration manquante pour les notifications (VAPID Key).");
          return;
        }

        const token = await getToken(messaging, {
          vapidKey
        });

        if (token && auth.currentUser) {
          await setDoc(doc(db, 'users', auth.currentUser.uid), {
            fcmTokens: arrayUnion(token),
            updatedAt: new Date()
          }, { merge: true });
          
          toast.success("Notifications activées !");
        }
      }
    } catch (error: any) {
      console.error('Error getting FCM token:', error);
      if (error?.message?.includes('applicationServerKey is not valid')) {
        toast.error("La clé VAPID configurée est invalide.");
      } else {
        toast.error("Erreur lors de l'activation des notifications.");
      }
    }
  };

  if (!isSupported || permission === 'granted') return null;

  if (inline) {
    return (
      <div className="p-4 bg-indigo-50 rounded-2xl border border-indigo-100 mb-4">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center text-white flex-shrink-0">
            <Bell size={16} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-indigo-900 mb-1">Restez connecté</p>
            <p className="text-xs text-indigo-700 mb-3">Activez les notifications pour ne manquer aucun message important.</p>
            <button
              onClick={requestPermission}
              className="w-full py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold hover:bg-indigo-700 transition-all shadow-md shadow-indigo-200"
            >
              Activer maintenant
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed bottom-4 right-4 z-[100]">
      <button
        onClick={requestPermission}
        className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white rounded-full shadow-lg hover:bg-indigo-700 transition-all animate-bounce"
      >
        <Bell size={18} />
        <span className="text-sm font-medium">Activer les notifications</span>
      </button>
    </div>
  );
}

import { useState, useEffect, useRef } from 'react';
import { X, Mic, MicOff, Video, VideoOff, PhoneOff, Maximize2, Minimize2, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { auth } from '../firebase';

interface CallOverlayProps {
  roomId: string;
  roomName: string;
  callType: 'voice' | 'video';
  isOrganizer: boolean;
  onClose: () => void;
}

declare global {
  interface Window {
    JitsiMeetExternalAPI: any;
  }
}

export default function CallOverlay({ roomId, roomName, callType, isOrganizer, onClose }: CallOverlayProps) {
  const [isMaximized, setIsMaximized] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const jitsiContainerRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<any>(null);

  const handleMuteAll = () => {
    if (apiRef.current && isOrganizer) {
      apiRef.current.executeCommand('muteEveryone');
    }
  };

  const handleLeave = () => {
    if (apiRef.current) {
      apiRef.current.executeCommand('hangup');
    }
    onClose();
  };

  useEffect(() => {
    const script = document.createElement('script');
    script.src = 'https://meet.jit.si/external_api.js';
    script.async = true;
    script.onload = () => {
      if (jitsiContainerRef.current) {
        const domain = 'meet.jit.si';
        const options = {
          roomName: `educonnect-${roomId}`,
          width: '100%',
          height: '100%',
          parentNode: jitsiContainerRef.current,
          userInfo: {
            displayName: auth.currentUser?.displayName || 'Étudiant',
            email: auth.currentUser?.email || ''
          },
          configOverwrite: {
            startWithAudioMuted: false,
            startWithVideoMuted: callType === 'voice',
            prejoinPageEnabled: false,
            disableDeepLinking: true,
          },
          interfaceConfigOverwrite: {
            TOOLBAR_BUTTONS: [
              'microphone', 'camera', 'closedcaptions', 'desktop', 'fullscreen',
              'fodeviceselection', 'hangup', 'profile', 'chat', 'recording',
              'livestreaming', 'etherpad', 'sharedvideo', 'settings', 'raisehand',
              'videoquality', 'filmstrip', 'invite', 'feedback', 'stats', 'shortcuts',
              'tileview', 'videobackgroundblur', 'download', 'help', 'mute-everyone',
              'security'
            ],
          }
        };
        
        apiRef.current = new window.JitsiMeetExternalAPI(domain, options);
        
        apiRef.current.addEventListeners({
          videoConferenceJoined: () => setIsLoaded(true),
          videoConferenceLeft: () => onClose(),
          readyToClose: () => onClose()
        });
      }
    };
    document.body.appendChild(script);

    return () => {
      if (apiRef.current) {
        apiRef.current.dispose();
      }
      document.body.removeChild(script);
    };
  }, [roomId, callType, onClose]);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9, y: 20 }}
      animate={{ 
        opacity: 1, 
        scale: 1, 
        y: 0,
        width: isMaximized ? '100%' : '400px',
        height: isMaximized ? '100%' : '500px',
        right: isMaximized ? 0 : '24px',
        bottom: isMaximized ? 0 : '24px',
        borderRadius: isMaximized ? '0px' : '24px'
      }}
      className="fixed z-[60] bg-gray-900 shadow-2xl overflow-hidden border border-white/10 flex flex-col"
    >
      {/* Header */}
      <div className="p-4 flex items-center justify-between bg-gray-800/50 border-b border-white/5">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg ${callType === 'video' ? 'bg-indigo-500/20 text-indigo-400' : 'bg-emerald-500/20 text-emerald-400'}`}>
            {callType === 'video' ? <Video size={18} /> : <Mic size={18} />}
          </div>
          <div>
            <h3 className="text-sm font-bold text-white truncate max-w-[150px]">
              {callType === 'video' ? 'Appel Vidéo' : 'Appel Vocal'}
            </h3>
            <p className="text-[10px] text-gray-400">Salon: {roomName}</p>
          </div>
        </div>
        
        <div className="flex items-center gap-2">
          {isOrganizer && isLoaded && (
            <button 
              onClick={handleMuteAll}
              className="p-2 text-gray-400 hover:text-indigo-400 hover:bg-indigo-400/10 rounded-lg transition-colors"
              title="Couper le micro de tous"
            >
              <MicOff size={18} />
            </button>
          )}
          <button 
            onClick={() => setIsMaximized(!isMaximized)}
            className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
          >
            {isMaximized ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
          <button 
            onClick={handleLeave}
            className="p-2 text-gray-400 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-colors"
            title="Quitter l'appel"
          >
            <PhoneOff size={18} />
          </button>
        </div>
      </div>

      {/* Jitsi Container */}
      <div className="flex-1 relative bg-black">
        {!isLoaded && (
          <div className="absolute inset-0 flex flex-col items-center justify-center space-y-4 text-gray-400">
            <Loader2 className="animate-spin text-indigo-500" size={32} />
            <p className="text-sm">Initialisation de l'appel...</p>
          </div>
        )}
        <div ref={jitsiContainerRef} className="w-full h-full" />
      </div>

      {/* Footer (Custom Controls if needed, but Jitsi has its own) */}
      {!isMaximized && (
        <div className="p-4 flex justify-center gap-4 bg-gray-800/50 border-t border-white/5">
          {isOrganizer && isLoaded && (
            <button 
              onClick={handleMuteAll}
              className="w-12 h-12 bg-indigo-500 hover:bg-indigo-600 text-white rounded-full flex items-center justify-center shadow-lg transition-all transform hover:scale-110"
              title="Couper le micro de tous"
            >
              <MicOff size={24} />
            </button>
          )}
          <button 
            onClick={handleLeave}
            className="w-12 h-12 bg-red-500 hover:bg-red-600 text-white rounded-full flex items-center justify-center shadow-lg transition-all transform hover:scale-110"
            title="Quitter l'appel"
          >
            <PhoneOff size={24} />
          </button>
        </div>
      )}
    </motion.div>
  );
}

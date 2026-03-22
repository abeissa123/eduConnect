importScripts('https://www.gstatic.com/firebasejs/10.11.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.11.0/firebase-messaging-compat.js');

// Initialize the Firebase app in the service worker by passing in
// your app's Firebase config object.
// https://firebase.google.com/docs/cloud-messaging/js/receive
firebase.initializeApp({
  apiKey: "AIzaSyDlePT2XIfQ6lrzo3NoB5_wn3aipeO4bD8",
  authDomain: "gen-lang-client-0372984866.firebaseapp.com",
  projectId: "gen-lang-client-0372984866",
  storageBucket: "gen-lang-client-0372984866.firebasestorage.app",
  messagingSenderId: "1081340024026",
  appId: "1:1081340024026:web:22b8e7947e4f416bcf81e3"
});

// Retrieve an instance of Firebase Messaging so that it can handle background
// messages.
const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] Received background message ', payload);
  // Customize notification here
  const notificationTitle = payload.notification.title;
  const notificationOptions = {
    body: payload.notification.body,
    icon: '/firebase-logo.png'
  };

  self.registration.showNotification(notificationTitle,
    notificationOptions);
});

/* Firebase is only needed to save a lead, so the SDK (about 250 KB of
   script) is no longer downloaded with the page. It loads the first time a
   visitor starts using a form (focus in any field), or when the browser is
   idle a few seconds after the page has loaded, and in any case before a
   lead is written: script.js calls window.__fbReady(), which resolves with
   the same db / collection / addDoc / serverTimestamp as before. */
const firebaseConfig = {
  apiKey:            "AIzaSyBCXFn13dHeCQ1-SO7-rAXQ2VKy75Vxqjg",
  authDomain:        "elevatewebdesigns-1fc3d.firebaseapp.com",
  projectId:         "elevatewebdesigns-1fc3d",
  storageBucket:     "elevatewebdesigns-1fc3d.firebasestorage.app",
  messagingSenderId: "778173951248",
  appId:             "1:778173951248:web:5922c9dcd1623b9e658995"
};

const SDK = "https://www.gstatic.com/firebasejs/10.12.0/";
let loading = null;

function loadFirebase() {
  if (!loading) {
    loading = Promise.all([
      import(SDK + "firebase-app.js"),
      import(SDK + "firebase-firestore.js"),
    ]).then(([{ initializeApp }, { getFirestore, collection, addDoc, serverTimestamp }]) => {
      const db = getFirestore(initializeApp(firebaseConfig));
      window.__db  = db;
      window.__col = collection;
      window.__add = addDoc;
      window.__ts  = serverTimestamp;
      return db;
    });
    loading.catch(() => { loading = null; }); // let a later attempt retry after a network blip
  }
  return loading;
}

window.__fbReady = loadFirebase;

// Warm it up as soon as someone starts filling in a form...
document.addEventListener("focusin", e => {
  if (e.target.closest && e.target.closest("input, textarea, select")) loadFirebase().catch(() => {});
}, { passive: true });

// ...or quietly once the page is loaded and the browser has nothing else to do
const idle = window.requestIdleCallback || (fn => setTimeout(fn, 1));
const warmLater = () => setTimeout(() => idle(() => loadFirebase().catch(() => {}), { timeout: 4000 }), 6000);
if (document.readyState === "complete") warmLater();
else window.addEventListener("load", warmLater, { once: true });

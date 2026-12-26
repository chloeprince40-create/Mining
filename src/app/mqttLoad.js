// Load the MQTT client only when multiplayer actually needs it.
// This keeps the first load free of a third-party script and works offline on the home screen.
let loading = null;

function isStaticMirror() {
  try {
    return typeof location !== 'undefined' && /\.github\.io$/i.test(String(location.hostname || ''));
  } catch {
    return false;
  }
}

export function mqttAvailable() {
  return typeof window !== 'undefined' && !!window.mqtt;
}

export function mqttMayLoad() {
  return mqttAvailable() || isStaticMirror();
}

export function mqttReady() {
  if (mqttAvailable()) return Promise.resolve(window.mqtt);
  if (typeof document === 'undefined') return Promise.reject(new Error('NO_MQTT'));
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://unpkg.com/mqtt/dist/mqtt.min.js';
      s.async = true;
      s.onload = () => {
        if (window.mqtt) resolve(window.mqtt);
        else { loading = null; reject(new Error('NO_MQTT')); }
      };
      s.onerror = () => {
        loading = null;
        try { s.remove(); } catch {}
        reject(new Error('NO_MQTT'));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

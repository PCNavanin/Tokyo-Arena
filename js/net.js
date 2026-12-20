import { MQTT_BROKER_URL, TOPIC_PREFIX } from './constants.js';

const utf8Decoder = new TextDecoder();

export const net = {
  role: 'local', // 'local' | 'host' | 'guest'
  client: null,
  roomCode: '',
  myPeerId: '',
  hostTopic: '',
  stateTopic: '',
  lobbyPlayers: [],
  joinRetryTimer: null,
  joinTimeoutTimer: null
};

export function makeRandomId(prefix) {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function publishJSON(topic, obj) {
  if (net.client && net.client.connected) {
    net.client.publish(topic, JSON.stringify(obj), { qos: 0 });
  }
}

export function clearNetTimers() {
  if (net.joinRetryTimer) { clearInterval(net.joinRetryTimer); net.joinRetryTimer = null; }
  if (net.joinTimeoutTimer) { clearTimeout(net.joinTimeoutTimer); net.joinTimeoutTimer = null; }
}

export function disconnectMQTT(resetRole = true) {
  clearNetTimers();
  if (net.client) {
    try { net.client.end(true); } catch (e) {}
    net.client = null;
  }
  if (resetRole) net.role = 'local';
}

export function hostConnectMQTT({ code, myId, onConnected, onReconnect, onError, onMessage }) {
  disconnectMQTT(false);
  net.role = 'host';
  net.roomCode = code;
  net.myPeerId = myId;
  net.hostTopic = `${TOPIC_PREFIX}/${code}/to-host`;
  net.stateTopic = `${TOPIC_PREFIX}/${code}/from-host`;

  const client = mqtt.connect(MQTT_BROKER_URL, {
    clientId: makeRandomId('kjhost'),
    clean: true,
    connectTimeout: 10000,
    reconnectPeriod: 2000
  });
  net.client = client;

  client.on('connect', () => {
    client.subscribe(net.hostTopic, { qos: 0 }, (err) => {
      onConnected(err);
    });
  });

  client.on('reconnect', () => onReconnect?.());
  client.on('error', (err) => onError?.(err));
  client.on('message', (topic, payload) => {
    if (topic !== net.hostTopic) return;
    try {
      onMessage(JSON.parse(utf8Decoder.decode(payload)));
    } catch (e) {}
  });
}

export function guestConnectMQTT({ code, myId, onSubscribeReady, onError, onMessage }) {
  disconnectMQTT(false);
  net.role = 'guest';
  net.roomCode = code;
  net.myPeerId = myId;
  net.hostTopic = `${TOPIC_PREFIX}/${code}/to-host`;
  net.stateTopic = `${TOPIC_PREFIX}/${code}/from-host`;

  const client = mqtt.connect(MQTT_BROKER_URL, {
    clientId: makeRandomId('kjguest'),
    clean: true,
    connectTimeout: 10000,
    reconnectPeriod: 2000
  });
  net.client = client;

  client.on('connect', () => {
    client.subscribe(net.stateTopic, { qos: 0 }, (err) => {
      if (!err) onSubscribeReady();
    });
  });

  client.on('error', (err) => onError?.(err));
  client.on('message', (topic, payload) => {
    if (topic !== net.stateTopic) return;
    try {
      onMessage(JSON.parse(utf8Decoder.decode(payload)));
    } catch (e) {}
  });
}

import mqtt from 'mqtt' 
                    
/**
 * A full‑featured MQTT client wrapper.
 * Encapsulates connection, session, keep‑alive, reconnection,
 * subscription management, publishing, and all protocol events.
 */
export default class MQTTClient {
  /**
   * @param {object} options – Same options accepted by mqtt.connect(), plus optional `url`.
   *   url: 'mqtt://host:port' – shorthand for protocol/host/port.
   *   clientId: string       – MQTT client identifier (auto‑generated if not set).
   *   clean: boolean         – clean session flag (default true).
   *   keepalive: number      – seconds between pings (default 60).
   *   username: string       – optional authentication.
   *   password: string/Buffer– password.
   *   reconnectPeriod: number– milliseconds between reconnection attempts (default 1000).
   *   connectTimeout: number – ms to wait for CONNACK (default 30000).
   *   will: { topic, payload, qos, retain } – Last Will and Testament.
   *   … plus all TLS options: ca, key, cert, rejectUnauthorized, etc.
   */
  constructor(options = {}) {
    // Normalise: allow passing a broker URL directly, or full options
    if (typeof options === 'string') {
      this.options = { url: options }
    } else {
      this.options = { ...options }
    }

    // Sensible defaults (MQTT.js provides defaults, but we mirror them for clarity)
    this.options.clientId  ??= `mqtt_client_${Math.random().toString(16).slice(2, 10)}`
    this.options.clean     ??= true
    this.options.keepalive ??= 60
    this.options.reconnectPeriod ??= 1000
    this.options.connectTimeout  ??= 30000

    // If a full URL is given, split it into protocol/host/port for clarity
    if (this.options.url) {
      const url = new URL(this.options.url)
      this.options.protocol  ??= url.protocol.replace(':', '')  // 'mqtt' or 'mqtts'
      this.options.hostname  ??= url.hostname
      this.options.port      ??= parseInt(url.port) || (url.protocol === 'mqtts:' ? 8883 : 1883)
      this.options.path      ??= url.pathname
    }

    // Underlying MQTT.js client (created on connect)
    this._client = null
    this._connected = false

    // Internal event handlers that we may need to manage
    this._internalHandlers = new Map()
    this._userHandlers = new Map()
  }

  /**
   * Connect to the broker. Returns a Promise that resolves to the client instance
   * once the 'connect' event fires, or rejects on connection error.
   */
  connect() {
    if (this._client) {
      return Promise.resolve(this)
    }

    return new Promise((resolve, reject) => {
      // Create the underlying MQTT.js client using all options
      this._client = mqtt.connect(this.options.url ? this.options.url : this.options, this.options)

      // Attach all user‑registered handlers that were stored before connect
      for (const [event, handlers] of this._userHandlers) {
        for (const handler of handlers) {
          this._client.on(event, handler)
        }
      }

      this._client.on('close', () => {
        this._connected = false;
      });

      // One‑time handlers for initial connection outcome
      const onConnect = () => {
        this._connected = true
        cleanup()
        resolve(this)
      }

      const onError = (err) => {
        cleanup()
        reject(err)
      }

      const cleanup = () => {
        this._client.removeListener('connect', onConnect)
        this._client.removeListener('error', onError)
      }

      this._client.once('connect', onConnect)
      this._client.once('error', onError)
    })
  }

  /**
   * Publish a message to a topic.
   * @param {string} topic
   * @param {string|Buffer} message
   * @param {object} [opts] - qos (0,1,2), retain (boolean)
   * @returns {Promise<void>}
   */
  publish(topic, message, opts = {}) {
    return new Promise((resolve, reject) => {
      if (!this._client) {
        reject(new Error('Not connected'))
        return
      }
      // retain : the broker saves last known msg from the topic, and sends emiditaly to new subscribers
      this._client.publish(topic, message, { qos: 0, retain: false, ...opts }, (err) => {
        if (err) reject(err)
        else resolve()
      })
    })
  }

  /**
   * Subscribe to a topic (or array of topics).
   * @param {string|string[]} topic - topic filter(s)
   * @param {object|number} [opts] - qos (0,1,2) or object { qos }
   * @returns {Promise<object>} granted QoS(es) // which is client instance itself
   */

  subscribe(topic, opts = {}) {
    return new Promise((resolve, reject) => {
      if (!this._client) return reject(new Error('Not connected'))
      const qos = typeof opts === 'number' ? opts : (opts.qos || 0)
      this._client.subscribe(topic, { qos }, (err, granted) => {
        if (err) reject(err)
        else resolve(granted)
      })
    })
  }

  /**
   * Unsubscribe from a topic or array of topics.
   * @param {string|string[]} topic
   * @returns {Promise<void>}
   */
  unsubscribe(topic) {
    return new Promise((resolve, reject) => {
      if (!this._client) return reject(new Error('Not connected'))
      this._client.unsubscribe(topic, (err) => {
        if (err) reject(err)
        else resolve()
      })
    })
  }

  /**
   * Register event listeners for MQTT events.
   * Supported events: 'connect', 'reconnect', 'close', 'disconnect', 'error',
   *                   'message', 'packetsend', 'packetreceive', 'offline', 'end'.
   * @param {string} event
   * @param {function} handler
   */
  on(event, handler) {
    if (!this._userHandlers.has(event)) {
      this._userHandlers.set(event, [])
    }
    this._userHandlers.get(event).push(handler)
    // If client already exists, attach the handler
    if (this._client) {
      this._client.on(event, handler)
    }
  }

  /**
   * Remove an event handler.
   */
  off(event, handler) {
    if (!this._userHandlers.has(event)) return
    const handlers = this._userHandlers.get(event)
    const idx = handlers.indexOf(handler)
    if (idx !== -1) {
      handlers.splice(idx, 1)
    }
    if (this._client) {
      this._client.removeListener(event, handler)
    }
  }

  /**
   * Disconnect gracefully (sends DISCONNECT packet).
   * @param {boolean} [force] - if true, destroy the socket immediately.
   * @returns {Promise<void>}
   */
  end(force = false) {
    return new Promise((resolve) => {
      if (!this._client) return resolve()
      this._client.end(force, resolve)
      this._connected = false
    })
  }

  /**
   * Manually trigger reconnection .
   */
  reconnect() {
    if (this._client) {
      this._client.reconnect()
    }
  }

  /**
   * Returns the current connected state.
   */
  get connected() {
    return this._connected
  }

  /**
   * Access to the underlying mqtt client object (TCP).
   */
  get raw() {
    return this._client
  }
}



/*
  What clean flag do :
    when clean is false :
      When the client disconnects:
        . The broker does preserve its session subscriptions.
        . Eligible QoS 1 and QoS 2 messages can be queued while the client is offline.
        . Messages published by clients subscribers while it is offline are queued as part of a persistent session.
        . When it reconnects using the same client ID, it can resume its previous session.
    
        IF client is offline and client publishes the msg with qos1 or 2, client stores it and publish it after connection
  
  KeepAlive:
    Keep Alive is a mechanism that allows the broker and client to detect whether the connection is still active 
    or whether the client has disappeared unexpectedly by sending PINGREQ, AND PINGRESP messages after in predefined time interval

 */
import { Aedes } from 'aedes'
import { createServer } from 'aedes-server-factory'

const port = parseInt(process.env.MQTT_PORT || '1883', 10)

// Access static method on Aedes class
const broker = await Aedes.createBroker()

// --- Authentication ---
broker.authenticate = (client, username, password, callback) => {
  const ok = username === 'test' && password?.toString() === 'test'
  callback(null, ok) // ok : authed or not
}

// --- Authorization (ACL) ---
broker.authorizePublish = (client, packet, callback) => {
  if (packet.topic.startsWith('emergency_messages') && client?.id !== 'dashboard-main') {
    const err = new Error('Not allowed')
    err.returnCode = 135
    return callback(err) 
  }
  callback(null)
}

broker.authorizeSubscribe = (client, sub, callback) => {
  callback(null, sub) // sub : sensors/temperature
}

// --- Connection events ---
broker.on('client', (client) => {
  console.log(`[CLIENT_CONNECTED] id: ${client.id}`)
})

broker.on('clientDisconnect', (client) => {
  console.log(`[CLIENT_DISCONNECTED] id: ${client.id}`)
})

// --- Message logging ---
broker.on('publish', (packet, client) => {
  if (client) {
    console.log(`[PUBLISH] client=${client.id} topic=${packet.topic}`)
  }
})

// --- Start TCP server ---
// Bind to 0.0.0.0 so Docker can expose it properly
const server = createServer(broker)

server.listen(port, '0.0.0.0', () => {
  console.log(`MQTT broker listening on port ${port}`)
})


/*
  client_obj :

  {
    id: 'dashboard-main',

    connected: true,
    connecting: false,
    closed: false,

    clean: true,
    version: 4,

    conn: Socket,

    client.conn / 	Underlying network connection (Socket/Stream),

    ... Other internal properties
  }

*/ 
  


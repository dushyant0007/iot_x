import MQTTClient from '../shared/mqtt_client.js'
import { EnvironmentalStation } from './environmental_station.js'

const clientId = '[device_mac:11123]'
const client = new MQTTClient({
  url: process.env.MQTT_BROKER_URL || 'mqtt://localhost:1883',
  clientId,
  clean: false, // persistent session
  keepalive: 60,
  username: 'test',
  password: 'test',
  will: {
    topic: 'env-station/'+clientId,
    payload: '{"connectivity": 0}',
    qos: 1,
    retain: true
  }
})

// Register event listeners before connecting
client.on('connect', () => {
  console.log('Connected to broker')
})

client.on('message', (topic, payload, packet) => {
  console.log(`Received on ${topic}: ${payload.toString()}`)
})

client.on('error', (err) => {
  console.error('Client error:', err)
})

client.on('close', () => {
  console.log('Connection closed')
})

// Connect
try {
  await client.connect()

  // Subscribe to topics after connection
  await client.subscribe('emergency_messages', { qos: 1 })
  console.log('Subscribed to emergency_messages')

  const device = new EnvironmentalStation();

  setInterval(async()=>{
      // Publish a message
      await client.publish('env-station/'+client.options.clientId, JSON.stringify(device.generateSensorData()), { qos: 1, retain: false })
  },5000)


} catch (err) {
  console.error('Connection failed:', err.message)
}
export class WearableDevice {
  constructor() {
    this.state = {
      latitude: 44.4056,
      longitude: 8.9463,
      altitude: 120,
      heart_rate: 78,
      body_temperature: 36.7,
      accelerometer_x: 0,
      accelerometer_y: 0,
      accelerometer_z: 1,
      battery_level: 100,
      connectivity: 1,
      sos: 0,
    };
  }

  generateSensorData() {
    // Simulate movement
    this.state.latitude += (Math.random() - 0.5) * 0.0002;
    this.state.longitude += (Math.random() - 0.5) * 0.0002;
    this.state.altitude += (Math.random() - 0.5) * 2;

    // Simulate physiological values
    this.state.heart_rate += (Math.random() - 0.5) * 6;
    this.state.body_temperature += (Math.random() - 0.5) * 0.05;

    // Simulate motion
    this.state.accelerometer_x = (Math.random() - 0.5) * 2;
    this.state.accelerometer_y = (Math.random() - 0.5) * 2;
    this.state.accelerometer_z = 1 + (Math.random() - 0.5) * 0.3;

    this.state.heart_rate = Math.max(
      45,
      Math.min(180, this.state.heart_rate)
    );

    this.state.battery_level = this.state.battery_level <= 5 ? 95 : this.state.battery_level - 0.05;

    this.state.connectivity = Math.random() > 0.05 ? 1 : 0;

    if(!this.state.connectivity){
      return {
        connectivity: this.state.connectivity,
        time_stamp : Date.now()
      }
    }
    
    return {
      latitude: Number(this.state.latitude.toFixed(6)),
      longitude: Number(this.state.longitude.toFixed(6)),
      altitude: Number(this.state.altitude.toFixed(2)),
      heart_rate: Number(this.state.heart_rate.toFixed(1)),
      body_temperature: Number(this.state.body_temperature.toFixed(2)),
      accelerometer_x: Number(this.state.accelerometer_x.toFixed(2)),
      accelerometer_y: Number(this.state.accelerometer_y.toFixed(2)),
      accelerometer_z: Number(this.state.accelerometer_z.toFixed(2)),
      battery_level: Number(this.state.battery_level.toFixed(2)),
      sos: this.state.sos,
      connectivity: this.state.connectivity,
      time_stamp : Date.now()
    };
  }



  triggerSOS() {
    this.state.sos = 1;
  }

  clearSOS() {
    this.state.sos = 0;
  }
}
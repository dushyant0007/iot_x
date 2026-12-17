// src/environmentalStation.js
export class EnvironmentalStation {
  constructor() {
    this.state = {
      temperature: 24,
      humidity: 55,
      smoke: 20,
      air_quality: 35,
      battery_level: 100,
      connectivity: 1,
    };
  }

  randomChange(value, amount) {
    return value + (Math.random() * amount * 2 - amount);
  }

  generateSensorData() {
    this.state.temperature = this.randomChange(
      this.state.temperature,
      0.5
    );

    this.state.humidity = Math.max(
      0,
      Math.min(100, this.randomChange(this.state.humidity, 2))
    );

    this.state.smoke = Math.max(
      0,
      this.randomChange(this.state.smoke, 5)
    );

    this.state.air_quality = Math.max(
      0,
      this.randomChange(this.state.air_quality, 4)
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
      temperature: Number(this.state.temperature.toFixed(2)),
      humidity: Number(this.state.humidity.toFixed(2)),
      smoke: Number(this.state.smoke.toFixed(2)),
      air_quality: Number(this.state.air_quality.toFixed(2)),
      battery_level: Number(this.state.battery_level.toFixed(2)),
      connectivity: this.state.connectivity,
      time_stamp: Date.now()
    };
  }
}
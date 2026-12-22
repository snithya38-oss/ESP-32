import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

const ESP32_SKETCH = `#include <WiFi.h>
#include <HTTPClient.h>

// Replace with your Wi-Fi credentials
const char* WIFI_SSID = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// Replace with your ThingSpeak WRITE API Key (KEEP THIS ONLY ON THE ESP32)
const char* THINGSPEAK_WRITE_API_KEY = "YOUR_WRITE_API_KEY";
const char* THINGSPEAK_SERVER = "http://api.thingspeak.com/update";

// HC-SR04 Ultrasonic Sensor pins
const int TRIG_PIN = 5;
const int ECHO_PIN = 18; // Use a voltage divider (5V -> 3.3V) on ECHO

unsigned long lastUploadMs = 0;
const unsigned long UPLOAD_INTERVAL_MS = 15000; // 15 seconds (ThingSpeak free limit)

float measureDistanceCm() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  long duration = pulseIn(ECHO_PIN, HIGH, 30000);
  if (duration == 0) return -1.0;
  return (duration * 0.0343) / 2.0;
}

void setup() {
  Serial.begin(115200);
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);

  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting to Wi-Fi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\\nConnected! IP: " + WiFi.localIP().toString());
}

void loop() {
  if (millis() - lastUploadMs >= UPLOAD_INTERVAL_MS) {
    lastUploadMs = millis();

    float distanceCm = measureDistanceCm();
    if (distanceCm >= 0 && WiFi.status() == WL_CONNECTED) {
      HTTPClient http;
      String url = String(THINGSPEAK_SERVER)
        + "?api_key=" + THINGSPEAK_WRITE_API_KEY
        + "&field1=" + String(distanceCm, 1);

      http.begin(url);
      int httpCode = http.GET();
      Serial.printf("Distance: %.1f cm | ThingSpeak HTTP %d\\n", distanceCm, httpCode);
      http.end();
    } else {
      Serial.println("Sensor timeout or Wi-Fi disconnected.");
    }
  }
}`;

const WIRING_ROWS = [
  { sensor: 'VCC', esp32: 'VIN (5V)', notes: 'HC-SR04 requires a 5V supply for reliable ultrasonic ranging.' },
  { sensor: 'GND', esp32: 'GND', notes: 'Connect to a shared ground pin on the ESP32.' },
  { sensor: 'TRIG', esp32: 'GPIO 5', notes: '3.3V digital trigger output works directly with HC-SR04.' },
  { sensor: 'ECHO', esp32: 'GPIO 18', notes: 'Use a 1kΩ / 2kΩ resistor divider to step 5V down to ~3.3V.' },
];

export const SetupGuideView: React.FC = () => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(ESP32_SKETCH);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-6 view-enter">
      {/* Step-by-step cloud & app setup */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-lg font-semibold text-slate-900">
          Connecting ESP32 &amp; ThingSpeak Cloud
        </h2>
        <p className="text-sm text-slate-600 mt-1 max-w-2xl leading-relaxed">
          Follow these steps to stream HC-SR04 ultrasonic distance readings from your ESP32 microcontroller to ThingSpeak Field 1 and monitor them live in this dashboard.
        </p>

        <ol className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5 text-sm">
          <li className="pb-4 border-b border-slate-100 md:border-b-0 md:pb-0">
            <p className="font-semibold text-slate-900">01. Create a ThingSpeak Channel</p>
            <p className="text-slate-600 mt-1 leading-relaxed">
              Sign in at ThingSpeak, create a new channel, and enable <span className="font-mono text-xs text-slate-800">Field 1</span> labeled <span className="font-medium text-slate-800">Distance (cm)</span>.
            </p>
          </li>
          <li className="pb-4 border-b border-slate-100 md:border-b-0 md:pb-0">
            <p className="font-semibold text-slate-900">02. Copy Your Keys Safely</p>
            <p className="text-slate-600 mt-1 leading-relaxed">
              Open the API Keys tab in ThingSpeak. Paste only the <span className="font-medium text-slate-800">Write API Key</span> into your ESP32 Arduino sketch below — never in the frontend web app.
            </p>
          </li>
          <li className="pb-4 border-b border-slate-100 md:border-b-0 md:pb-0">
            <p className="font-semibold text-slate-900">03. Flash the ESP32 Firmware</p>
            <p className="text-slate-600 mt-1 leading-relaxed">
              Upload the sketch below using Arduino IDE (ESP32 board package installed). Readings upload every 15 seconds to respect ThingSpeak’s free-tier update interval.
            </p>
          </li>
          <li>
            <p className="font-semibold text-slate-900">04. Connect This Dashboard</p>
            <p className="text-slate-600 mt-1 leading-relaxed">
              Click <span className="font-medium text-slate-800">Channel Settings</span> in the top right and enter your numeric Channel ID plus your Read API Key (if the channel is private).
            </p>
          </li>
        </ol>
      </section>

      {/* Wiring Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h3 className="text-base font-semibold text-slate-900">
            Hardware Wiring Reference (ESP32 + HC-SR04)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Step down the ECHO signal from 5V to 3.3V with a resistor divider to protect the ESP32 GPIO input.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50/70 border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-2.5 px-6 whitespace-nowrap">HC-SR04 Pin</th>
                <th className="py-2.5 px-4 whitespace-nowrap">ESP32 Pin</th>
                <th className="py-2.5 px-6">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {WIRING_ROWS.map((row) => (
                <tr key={row.sensor}>
                  <td className="py-3 px-6 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                    {row.sensor}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-800 whitespace-nowrap">
                    {row.esp32}
                  </td>
                  <td className="py-3 px-6 text-xs text-slate-600">
                    {row.notes}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ESP32 Arduino Sketch */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              ESP32 Arduino Firmware Sketch
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Measures ultrasonic echo pulse duration and posts distance (cm) to ThingSpeak Field 1 every 15 seconds.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy Sketch
              </>
            )}
          </button>
        </div>
        <pre className="p-6 bg-slate-950 text-slate-100 text-xs font-mono leading-relaxed overflow-x-auto">
          <code>{ESP32_SKETCH}</code>
        </pre>
      </section>

      {/* Local Run Instructions */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <h3 className="text-base font-semibold text-slate-900">
          Running This Dashboard Locally
        </h3>
        <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <p className="font-semibold text-slate-900 mb-1.5">1. Install Dependencies</p>
            <code className="font-mono text-blue-700">npm install</code>
          </div>
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <p className="font-semibold text-slate-900 mb-1.5">2. Optional .env Defaults</p>
            <code className="font-mono text-blue-700 block">THINGSPEAK_CHANNEL_ID=...</code>
            <code className="font-mono text-blue-700 block mt-0.5">THINGSPEAK_READ_API_KEY=...</code>
          </div>
          <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
            <p className="font-semibold text-slate-900 mb-1.5">3. Start Server</p>
            <code className="font-mono text-blue-700">npm run dev</code>
            <span className="block text-slate-500 mt-1">Opens on port 3000</span>
          </div>
        </div>
      </section>
    </div>
  );
};

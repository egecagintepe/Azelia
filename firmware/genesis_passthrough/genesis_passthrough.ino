// AZELIA OP-00 GENESIS — GPS baud auto-detect + raw NMEA passthrough
// Wiring: GPS TX -> Mega pin 19 (RX1), GPS GND -> GND, GPS VCC -> 3.3V, GPS RX: not connected
const unsigned long USB_BAUD = 115200;
const unsigned long CANDIDATES[] = {9600, 4800, 19200, 38400, 57600, 115200};
const uint8_t N_CAND = sizeof(CANDIDATES) / sizeof(CANDIDATES[0]);
unsigned long gpsBaud = 0;

bool probeBaud(unsigned long baud) {
  Serial1.end();
  Serial1.begin(baud);
  delay(50);
  while (Serial1.available()) Serial1.read();

  const char pat[] = "$GP";
  uint8_t idx = 0;
  uint16_t total = 0, printable = 0, hits = 0;
  unsigned long t0 = millis();

  while (millis() - t0 < 2500) {
    if (!Serial1.available()) continue;
    char c = Serial1.read();
    total++;
    if ((c >= 32 && c < 127) || c == '\r' || c == '\n') printable++;
    if (c == pat[idx]) {
      if (++idx == 3) { hits++; idx = 0; }
    } else {
      idx = (c == '$') ? 1 : 0;
    }
  }

  Serial.print(F("[SCAN] ")); Serial.print(baud);
  Serial.print(F(" baud | bytes=")); Serial.print(total);
  Serial.print(F(" printable=")); Serial.print(printable);
  Serial.print(F(" $GP=")); Serial.println(hits);

  return hits >= 2 && (uint32_t)printable * 10 >= (uint32_t)total * 9;
}

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(USB_BAUD);
  Serial.println(F("[GENESIS] GPS baud scan starting..."));

  for (uint8_t round = 1; gpsBaud == 0; round++) {
    Serial.print(F("[SCAN] Round ")); Serial.println(round);
    for (uint8_t i = 0; i < N_CAND && gpsBaud == 0; i++) {
      if (probeBaud(CANDIDATES[i])) gpsBaud = CANDIDATES[i];
    }
  }

  Serial.print(F("[GENESIS] GPS locked at ")); Serial.print(gpsBaud);
  Serial.println(F(" baud. Raw NMEA passthrough:"));
}

void loop() {
  while (Serial1.available()) {
    char c = Serial1.read();
    Serial.write(c);
    if (c == '$') digitalWrite(LED_BUILTIN, !digitalRead(LED_BUILTIN));
  }
}

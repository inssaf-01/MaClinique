-- Indexes used by the 14-day availability lookup.
CREATE INDEX IF NOT EXISTS "Appointment_doctor_schedule_status_idx"
  ON "Appointment" ("doctorId", "startsAt", "endsAt", "status");

CREATE INDEX IF NOT EXISTS "Appointment_room_schedule_status_idx"
  ON "Appointment" ("roomId", "startsAt", "endsAt", "status");

CREATE INDEX IF NOT EXISTS "Operation_room_schedule_status_idx"
  ON "Operation" ("roomId", "scheduledStart", "scheduledEnd", "status");

CREATE INDEX IF NOT EXISTS "Operation_responsible_schedule_status_idx"
  ON "Operation" ("responsibleDoctorId", "scheduledStart", "scheduledEnd", "status");

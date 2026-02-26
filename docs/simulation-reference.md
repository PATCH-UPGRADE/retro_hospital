# Simulation Reference

Complete reference for all state machines, timing parameters, intake/outflow rates, and staffing.

## Patient Intake & Outflow

**Arrival rate:** 4 patients per game-hour (configurable in `SimulationConfig.ts`)

**Severity distribution:**
| Severity | Probability | Triage Priority |
|----------|------------|-----------------|
| Minor    | 60%        | 5 (lowest)      |
| Moderate | 30%        | 3               |
| Severe   | 10%        | 1 (highest)     |

**Expected patient journey time** (game-minutes, varies by complaint):
| Complaint | Tests Required | Estimated Total |
|-----------|---------------|-----------------|
| Headache | none | 25–65 min |
| Laceration | none | 25–65 min |
| Back Pain | none (optional xray) | 25–65 min |
| Fracture | xray | 55–200 min |
| Dizziness | blood_work | 55–200 min |
| Allergic Reaction | blood_work | 55–200 min |
| Fever | blood_work + urinalysis | 80–250 min |
| Abdominal Pain | blood_work | 55–200 min |
| Chest Pain | blood_work + ecg | 80–250 min |
| Shortness of Breath | blood_work + xray | 80–250 min |

**Throughput bottlenecks:** 6 exam rooms, rooms stay reserved while patient is at lab. At 4 patients/hour with average 60–150 min room occupancy, queues build during peak hours.

---

## State Machines

### Patient (`src/simulation/entities/Patient.ts`)

```
Arriving ──► WaitingForCheckIn ──► CheckingIn ──► WaitingForTriage ──► InTriage
                                                                          │
                    ┌─────────────────────────────────────────────────────┘
                    ▼
              WaitingForRoom ──► MovingToExam ──► WaitingForDoctor ──► InExam
                                                                        │
                          ┌──────────────── (no tests) ─────────────────┤
                          │                                             │
                          │              (tests ordered) ───────────────┘
                          │                     │
                          │                     ▼
                          │               MovingToLab ──► WaitingForTest ◄─┐
                          │                                    │           │
                          │                                    ▼           │
                          │                                  InTest ───────┘
                          │                                    │     (more tests)
                          │                                    │
                          │                                    ▼ (all tests done)
                          │                          MovingToExamPostTest
                          │                                    │
                          │                                    ▼
                          │                           WaitingForResults ──► InReview
                          │                                                    │
                          ├──────────── (no pharmacy) ◄────────────────────────┤
                          │                                                    │
                          │              (pharmacy needed) ────────────────────┘
                          │                     │
                          │                     ▼
                          │             MovingToPharmacy ──► AtPharmacy
                          │                                      │
                          ▼                                      ▼
                    InTreatment ──► Discharging ──► Discharged (removed from sim)
```

**State behaviors:**
| State | Behavior | Duration |
|-------|----------|----------|
| Arriving | moveAlongPath to reception | travel time |
| WaitingForCheckIn | idle, waitTime accumulates | until receptionist free |
| CheckingIn | actionTimer ticks | 3–5 min |
| WaitingForTriage | idle | until nurse free |
| InTriage | actionTimer ticks | complaint-specific (see below) |
| WaitingForRoom | idle, priority-sorted queue | until room + doctor free |
| MovingToExam | moveAlongPath to exam room | travel time |
| WaitingForDoctor | idle | until doctor arrives |
| InExam | actionTimer ticks | complaint-specific (see below) |
| MovingToLab | moveAlongPath to lab | travel time |
| WaitingForTest | idle | until technician free |
| InTest | actionTimer ticks | test-specific (see below) |
| MovingToExamPostTest | moveAlongPath back to exam room | travel time |
| WaitingForResults | idle | until doctor free |
| InReview | actionTimer ticks | 5–10 min |
| MovingToPharmacy | moveAlongPath to pharmacy | travel time |
| AtPharmacy | actionTimer ticks | 5–10 min |
| InTreatment | actionTimer ticks | diagnosis-specific (see below) |
| Discharging | moveAlongPath to entrance | travel time |
| Discharged | terminal, entity removed | — |

---

### Doctor (`src/simulation/entities/Doctor.ts`)

```
OffShift ──► Idle ◄──► MovingToPatient ──► Examining ──► Idle
                │                                          │
                │              ┌── (tests ordered) ────────┘
                │              │
                ├──► MovingToPatient ──► ReviewingResults ──► Treating ──► Idle
                │                                              │
                │              ┌── (pharmacy needed) ──────────┘
                │              ▼
                │            Idle (doctor freed, patient goes to pharmacy alone)
                │
                ├──► OnBreak ──► Idle
                └──► OffShift
```

| State | Trigger | Duration |
|-------|---------|----------|
| OffShift | Outside shift hours | until shift starts |
| Idle | Task complete; `isAvailable = true` | — |
| MovingToPatient | Patient + room assigned | travel time |
| Examining | Both arrived at exam room | complaint exam time |
| ReviewingResults | Doctor arrives for post-test review | 5–10 min |
| Treating | Treatment begins | diagnosis treatment time |
| OnBreak | Scheduled break | break duration |

---

### Nurse (`src/simulation/entities/Nurse.ts`)

```
OffShift ──► Idle ◄──► MovingToPatient ──► Triaging ──► Idle
                │
                ├──► Assisting ──► Idle
                ├──► Administering ──► Idle
                ├──► OnBreak ──► Idle
                └──► OffShift
```

Primary role: triage. Duration = complaint's `triageMinutes` or fallback `randBetween(3, 8)`.

---

### Receptionist (`src/simulation/entities/Receptionist.ts`)

```
Idle ◄──► CheckingIn ──► Idle
  │
  └──► Scheduling ──► Idle
```

Always on shift (no shift hours). Check-in duration: `randBetween(3, 5)` min.

---

### Technician (`src/simulation/entities/Technician.ts`)

```
OffShift ──► Idle ◄──► Operating ──► Idle
                │
                ├──► Maintaining ──► Idle
                └──► OffShift
```

Runs tests in the lab. Duration = test-specific (see test durations below).

---

### Medical Device (`src/simulation/devices/MedicalDevice.ts`)

```
Idle ──► InUse ──► Idle
            │
            └──► Broken ──► Maintenance ──► Idle
```

- Maintenance interval: 480 game-minutes (8 hours of use)
- Breakdown chance: 0.1% per tick when overdue for maintenance

---

## Timing Parameters

### Check-in
`randBetween(3, 5)` game-minutes

### Triage (per complaint)
| Complaint | Triage Duration | Severity |
|-----------|----------------|----------|
| Chest Pain | 3 min | Severe |
| Shortness of Breath | 3 min | Severe |
| Allergic Reaction | 3 min | Moderate |
| Fracture | 4 min | Moderate |
| Laceration | 4 min | Minor |
| Abdominal Pain | 5 min | Moderate |
| Headache | 5 min | Minor |
| Fever | 5 min | Moderate |
| Back Pain | 5 min | Minor |
| Dizziness | 5 min | Minor |

Fallback (no complaint data): `randBetween(3, 8)`

### Exam (per complaint)
| Complaint | Exam Min | Exam Max |
|-----------|----------|----------|
| Headache | 8 | 12 |
| Laceration | 8 | 12 |
| Back Pain | 8 | 12 |
| Allergic Reaction | 8 | 12 |
| Abdominal Pain | 10 | 15 |
| Fracture | 10 | 15 |
| Fever | 10 | 15 |
| Dizziness | 10 | 15 |
| Shortness of Breath | 12 | 18 |
| Chest Pain | 15 | 20 |

Fallback: `randBetween(8, 15)`

### Tests (per type)
| Test | Min | Max | Category |
|------|-----|-----|----------|
| ecg | 5 | 15 | Lab |
| xray | 10 | 20 | Imaging |
| urinalysis | 10 | 20 | Lab |
| blood_work | 15 | 30 | Lab |
| ct_scan | 20 | 45 | Imaging |

### Required Tests by Complaint
| Complaint | Required Tests | Optional |
|-----------|---------------|----------|
| Headache | — | ct_scan |
| Laceration | — | — |
| Back Pain | — | xray |
| Fracture | xray | — |
| Dizziness | blood_work | — |
| Allergic Reaction | blood_work | — |
| Abdominal Pain | blood_work | ct_scan |
| Fever | blood_work, urinalysis | — |
| Chest Pain | blood_work, ecg | ct_scan |
| Shortness of Breath | blood_work, xray | ct_scan |

### Result Review
`randBetween(5, 10)` game-minutes

### Pharmacy
`randBetween(5, 10)` game-minutes

### Treatment (per diagnosis)
| Diagnosis | Type | Min | Max | Pharmacy? |
|-----------|------|-----|-----|-----------|
| Tension Headache | observation | 5 | 15 | no |
| Muscle Strain | observation | 5 | 15 | no |
| Minor Laceration | procedure | 10 | 20 | no |
| Migraine | medication | 10 | 30 | yes |
| Viral Infection | medication | 10 | 20 | yes |
| UTI | medication | 10 | 20 | yes |
| Vertigo | medication | 10 | 20 | yes |
| Gastritis | medication | 15 | 30 | yes |
| Anemia | medication | 15 | 30 | yes |
| Mild Allergic Reaction | medication | 15 | 30 | yes |
| Asthma Exacerbation | medication | 15 | 30 | yes |
| Deep Laceration | procedure | 20 | 40 | yes |
| Simple Fracture | procedure | 20 | 40 | yes |
| Herniated Disc | medication | 15 | 30 | yes |
| Angina | medication | 30 | 60 | yes |
| Pneumonia | medication | 30 | 60 | yes |
| Anaphylaxis | medication | 30 | 60 | yes |
| Appendicitis | surgery | 45 | 90 | yes |
| Myocardial Infarction | surgery | 60 | 120 | yes |
| Compound Fracture | surgery | 60 | 120 | yes |
| Pulmonary Embolism | surgery | 60 | 120 | yes |

Fallback (no diagnosis): `randBetween(5, 15)`

### Room Cleaning
3 game-minutes after room is released (RoomManager)

---

## Staffing & Shifts

### Doctors (5)
| Name | Specialty | Shift |
|------|-----------|-------|
| Dr. Chen | General | 6:00–18:00 |
| Dr. Patel | General | 6:00–18:00 |
| Dr. Johnson | Surgery | 8:00–20:00 |
| Dr. Garcia | Emergency | 18:00–6:00 |
| Dr. Kim | General | 14:00–2:00 |

**Concurrent coverage:**
| Hours | Doctors on shift |
|-------|-----------------|
| 2:00–6:00 | 1 (Garcia) |
| 6:00–8:00 | 2 (Chen, Patel) |
| 8:00–14:00 | 3 (+Johnson) |
| 14:00–18:00 | 4 (+Kim) |
| 18:00–20:00 | 3 (Johnson, Garcia, Kim) |
| 20:00–2:00 | 2 (Garcia, Kim) |

### Nurses (6)
| Name | Shift |
|------|-------|
| Adams | 6:00–18:00 |
| Brown | 6:00–18:00 |
| Clark | 8:00–20:00 |
| Davis | 18:00–6:00 |
| Evans | 14:00–2:00 |
| Foster | 6:00–18:00 |

### Receptionists (2)
Alice, Bob — always on shift (no shift hours)

### Technicians (2)
| Name | Shift |
|------|-------|
| Martinez | 6:00–18:00 |
| Wilson | 10:00–22:00 |

**Gap:** No technician coverage 22:00–6:00. Lab tests queue overnight.

---

## Room Capacity

| Room | Type | Capacity | Count |
|------|------|----------|-------|
| Reception | Reception | 4 | 1 |
| Waiting Room | WaitingRoom | 20 | 1 |
| Pharmacy | Pharmacy | 4 | 1 |
| Exam 1–6 | ExamRoom | 2 each | 6 |
| ER Bay 1–2 | ER | 4 each | 2 |
| OR 1–2 | OR | 4 each | 2 |
| Laboratory | Lab | 6 | 1 |
| ICU 1–4 | ICU | 2 each | 4 |
| Office 1–4 | Office | 2 each | 4 |

**Exam room flow:** Reserved → Occupied → Cleaning (3 min) → Available. Rooms stay reserved while patient is at lab/pharmacy.

---

## Order Status Lifecycle

```
Ordered → PatientEnRoute → InProgress → Completed → Reviewed
```

Created in step 5 (processOrderCreation), routed in step 6, started in step 7, completed in step 8, reviewed in step 10.

---

## Scheduler Pipeline (14 steps per tick)

1. **processCheckIns** — match idle receptionists to arriving patients
2. **processTriageQueue** — match idle nurses to checked-in patients
3. **assignRoomsAndDoctors** — assign one waiting patient to a free room + doctor
4. **processExams** — detect doctor+patient both arrived, start exam timer
5. **processOrderCreation** — exam complete → create test orders or diagnose
6. **processOrderRouting** — send patients with orders to lab
7. **processLabQueue** — match idle technicians to patients waiting for tests
8. **processTestCompletion** — detect completed tests, queue next test or finish
9. **processPostTestRouting** — all tests done → route patient back to exam room
10. **processResultReview** — assign doctor to review results, then diagnose
11. **processPharmacy** — detect pharmacy arrival, run pharmacy timer
12. **processTreatments** — detect treatment complete → start discharge
13. **processDischarges** — release room, free doctor, path patient to exit
14. **roomManager.update** — tick cleaning timers on released rooms

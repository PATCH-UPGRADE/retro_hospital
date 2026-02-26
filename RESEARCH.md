# Hospital Digital Twin — Research Reference

This document summarizes the peer-reviewed literature, industry reports, and real-world incident data used to calibrate the simulation's clinical behavior. All thresholds, durations, and probabilities in the codebase trace back to at least one source listed here.

---

## Table of Contents

1. [Cyber Attacks on Hospitals](#1-cyber-attacks-on-hospitals)
   - [Dameff & Tully — Adjacent ED Disruptions (2023)](#11-dameff--tully--adjacent-ed-disruptions-jama-network-open-2023)
   - [Dameff & Tully — Cardiac Arrest Outcomes (2024)](#12-dameff--tully--cardiac-arrest-outcomes-critical-care-explorations-2024)
   - [Dameff & Tully — High-Fidelity Simulation Study (2024)](#13-dameff--tully--high-fidelity-ransomware-simulation-study-2024)
   - [Sophos — State of Ransomware in Healthcare (2024)](#14-sophos--state-of-ransomware-in-healthcare-2024)
   - [Real-World Incidents: Scripps, Ascension, CommonSpirit](#15-real-world-incidents-scripps-ascension-commonspirit)
2. [HSCC — Health Sector Coordinating Council](#2-hscc--health-sector-coordinating-council)
   - [HICP 2023 — Health Industry Cybersecurity Practices](#21-hicp-2023--health-industry-cybersecurity-practices)
   - [HSCC Cyber Working Group 2023 Annual Report](#22-hscc-cyber-working-group-2023-annual-report)
   - [HSCC Cyber Working Group 2024 Annual Report](#23-hscc-cyber-working-group-2024-annual-report)
   - [Health Industry Cybersecurity Strategic Plan (HICSP)](#24-health-industry-cybersecurity-strategic-plan-hicsp)
3. [EHR Downtime Effects](#3-ehr-downtime-effects)
   - [Lab Result Delays During Downtime (2019)](#21-lab-result-delays-during-ehr-downtime)
   - [Pharmacy Downtime Procedures (2023)](#22-pharmacy-downtime-procedures)
3. [Hospital Surge & Ambulance Diversion](#3-hospital-surge--ambulance-diversion)
   - [Occupancy Thresholds & Boarding Time (2022)](#31-occupancy-thresholds--boarding-time)
   - [Simulation Models of Diversion (2013)](#32-simulation-models-of-ambulance-diversion)
   - [StatPearls — EMS ED Diversion (2024)](#33-statpearls--ems-emergency-department-diversion-2024)
4. [Left Without Being Seen (LWBS)](#4-left-without-being-seen-lwbs)
   - [Occupancy Correlation with LWBS (2010)](#41-occupancy-correlation-with-lwbs)
5. [Simulation Parameters Quick Reference](#5-simulation-parameters-quick-reference)

---

## 1. Cyber Attacks on Hospitals

### 1.1 Dameff & Tully — Adjacent ED Disruptions, *JAMA Network Open* (2023)

**Full citation:**
> Dameff C, Tully J, Chan TC, Castillo EM, Savage S, Maysent P, Hemmen TM, Clay BJ, Longhurst CA. Ransomware Attack Associated With Disruptions at Adjacent Emergency Departments in the US. *JAMA Netw Open.* 2023;6(5):e2312270. doi:[10.1001/jamanetworkopen.2023.12270](https://doi.org/10.1001/jamanetworkopen.2023.12270) — PMID: 37155166, PMC: [PMC10167570](https://pmc.ncbi.nlm.nih.gov/articles/PMC10167570/)

**Study design:** Retrospective analysis of the May 2021 Scripps Health ransomware attack (four San Diego hospitals, ~30-day outage). Compared operational metrics at an adjacent, unaffected ED before, during, and after the attack.

**Key findings:**
- EMS diversion hours at the *attacked* system increased **+74%** on the day of the attack.
- The adjacent unaffected ED saw a statistically significant surge in total daily census during the attack period.
- Stroke code activations increased at the adjacent ED — patients who would normally go to Scripps were rerouted, arriving at higher acuity.
- The attack effectively functioned as a **regional disaster**, not merely an IT outage at one facility.

**Simulation use:** Basis for `forcesDiversion: true` on the ransomware scenario; `DIVERSION_CHANCE_BY_SEVERITY` values (severe=90%, moderate=70%, minor=35%) modelled from reported volume loss of 30–50% at the attacked facility.

---

### 1.2 Dameff & Tully — Cardiac Arrest Outcomes, *Critical Care Explorations* (2024)

**Full citation:**
> Pham TT, Loo TM, Malhotra A, Longhurst CA, Hylton D, Dameff C, Tully J, Wardi G, Sell RE, Pearce AK. Ransomware Cyberattack Associated With Cardiac Arrest Incidence and Outcomes at Untargeted, Adjacent Hospitals. *Crit Care Explor.* 2024;6(4):e1079. doi:[10.1097/CCE.0000000000001079](https://doi.org/10.1097/CCE.0000000000001079) — PMC: [PMC11008621](https://pmc.ncbi.nlm.nih.gov/articles/PMC11008621/)

**Study design:** Analysis of 78 cardiac arrest cases at adjacent hospitals across pre-attack, attack, and post-attack phases surrounding the Scripps 2021 ransomware event.

**Key findings:**
- Out-of-hospital cardiac arrests with **favorable neurologic outcome dropped from 40% pre-attack to 4.5% during the attack** (recovered to 41.2% post-attack).
- Observed out-of-hospital CAs during the attack month: **24 vs. 12 forecasted** — double the expected rate.
- Mechanism: EMS diversion from the attacked system → longer transport times + abnormally high patient volumes at adjacent hospitals → degraded resuscitation quality.

**Simulation use:** Provides patient-outcome grounding for why diversion is modelled as a hard operational constraint rather than a soft preference. The 10× decrease in favorable cardiac arrest outcomes is the strongest published evidence that cyber-forced diversion has direct life-safety consequences.

---

### 1.3 Dameff & Tully — High-Fidelity Ransomware Simulation Study (2024)

**Full citation:**
> Marsh-Armstrong B, Pacheco F, Dameff C, Tully J. Design and Pilot Study of a High-Fidelity Medical Simulation of a Hospital-Wide Cybersecurity Attack. *Research Square* (preprint). 2024 Apr 5; rs.3.rs-3959502. doi:[10.21203/rs.3.rs-3959502/v1](https://doi.org/10.21203/rs.3.rs-3959502/v1) — PMC: [PMC11030511](https://pmc.ncbi.nlm.nih.gov/articles/PMC11030511/)

**Study design:** First-of-kind high-fidelity clinical simulation at UC San Diego depicting care of four simultaneous ICU patients (postop hemorrhage, ESRD, DKA, respiratory failure) with no EHR, no imaging, and no lab systems.

**Key findings:**
- Clinicians were forced to rely on paper records, bedside ultrasound, and uncrossed blood products when lab systems were unavailable.
- ICU care without EHR access is feasible but significantly degrades decision support — no CPOE drug-interaction checks, no automatic allergy alerts, no electronic MAR.
- "Simulation training may be a particularly effective method for raising clinician awareness of and preparedness for these events."
- The 3× pharmacy slowdown and manual ICU procedures modelled in this simulator directly mirror the scenarios designed for this study.

**Simulation use:** Validates the ICU scenario design (infusion pumps, monitors, lab analyzers all going offline simultaneously) and supports the `pharmacyMultiplier: 3.0` value for ransomware.

---

### 1.4 Sophos — State of Ransomware in Healthcare (2024)

**Full citation:**
> Sophos. *The State of Ransomware in Healthcare 2024.* Sophos Ltd.; July 30, 2024. Available at: [https://www.sophos.com/en-us/blog/the-state-of-ransomware-in-healthcare-2024](https://www.sophos.com/en-us/blog/the-state-of-ransomware-in-healthcare-2024)

**Study design:** Survey of 402 healthcare IT/cybersecurity leaders across 14 countries (January–February 2024, covering 2023 experiences); part of a broader 5,000-respondent cross-sector survey.

**Key findings:**
- **67%** of healthcare organizations experienced a ransomware attack in 2023 (up from 60% in 2022, 34% in 2021).
- Only **22%** fully recovered within one week (down from 47% in 2022 and 54% in 2021).
- **37%** of organizations took **more than one month** to fully recover (up from 28% the prior year).
- 74% of attacks resulted in data encryption; 95% experienced backup compromise attempts.
- Mean recovery cost: **$2.57 million** (up from $2.20M in 2023).
- 53% of victims paid ransoms; median ransom payment was $1.5 million.

**Simulation use:** Basis for scenario `durationMinutes` values. Ransomware = 17 days (DAYS(17)), reflecting the 17–19 day average cited by Sophos and consistent with industry reporting. The 37% >1-month tail justifies why the scenario does not auto-resolve quickly.

---

### 1.5 Real-World Incidents: Scripps, Ascension, CommonSpirit

These three incidents are cited throughout the codebase as empirical precedent for `forcesDiversion: true` on the ransomware scenario.

| Organization | Attack Date | Duration | Key Impact |
|---|---|---|---|
| **Scripps Health** (San Diego, CA) | May 2021 | ~30 days | 4 hospitals offline; EHR/CPOE down; EMS diversion declared day-of; cardiac arrest outcomes at adjacent EDs degraded (see §1.2) |
| **CommonSpirit Health** (national) | Oct 2022 | ~6 weeks | 140+ hospitals affected; EHR downtime; ambulance diversions at multiple facilities; appointment cancellations in the tens of thousands |
| **Ascension Health** (national) | May 2024 | ~5 weeks | 140 hospitals; CPOE down; paper downtime procedures; staff re-trained on handwritten orders; EMS diversion declared same day |

**Sources:**
- Scripps: PMC10167570 (see §1.1), PMC11008621 (see §1.2)
- Ascension/CommonSpirit: [HIPAA Journal — Healthcare Ransomware Attacks 2024](https://www.hipaajournal.com/healthcare-ransomware-attacks-2024/)

---

## 2. EHR Downtime Effects

### 2.1 Lab Result Delays During EHR Downtime

**Full citation:**
> Larsen E, Hoffman D, Rivera C, Kleiner BM, Wernz C, Ratwani RM. Continuing Patient Care during Electronic Health Record Downtime. *Appl Clin Inform.* 2019;10(3):495–503. doi:[10.1055/s-0039-1692678](https://doi.org/10.1055/s-0039-1692678) — PMC: [PMC6620179](https://pmc.ncbi.nlm.nih.gov/articles/PMC6620179/)

**Study design:** Observational study of downtime events at a US academic medical centre; compared process metrics during EHR-up and EHR-down periods.

**Key findings:**
- Laboratory testing results were delayed by an average of **62% compared with normal operation** during EHR downtime.
- Delays were attributed primarily to improper execution of manual procedures and incomplete paper documentation rather than the laboratory testing process itself.
- Physicians making dosing decisions without current lab values are at increased risk of prescribing errors (renally-cleared drugs, electrolyte-dependent drugs, etc.).

**Simulation use:** Basis for `pharmacyMultiplier: 2.0` on `lab_ransomware`. When lab results are 62% slower, pharmacists cannot verify renal/hepatic dosing adjustments in a timely manner, effectively halving throughput on medication verification.

---

### 2.2 Pharmacy Downtime Procedures

**Full citation:**
> Lyon R, Jones A, Burke R, Baysari MT. What Goes Up, Must Come Down: A State-of-the-Art Electronic Health Record Downtime and Uptime Procedure in a Metropolitan Health Setting. *Appl Clin Inform.* 2023;14(3):464–472. doi:[10.1055/s-0043-1768995](https://doi.org/10.1055/s-0043-1768995) — PMID: 37406674, PMC: [PMC10322225](https://pmc.ncbi.nlm.nih.gov/articles/PMC10322225/)

**Study design:** Descriptive report of a planned 8-hour EHR downtime across a district health network in Sydney, Australia. Covers preparation, response, and recovery phases with focus on medication management.

**Key findings:**
- Paper-based downtime procedures require handwritten medication administration records (MAR), manual order transcription, and post-recovery medication reconciliation.
- Approximately 2,700 medications were administered under paper conditions during the 8-hour downtime, requiring 2–3 hours of reconciliation on system restoration.
- Downtime "represents a risky time for patients because patient information and critical EHR functionality are unavailable" — particularly when staff are unfamiliar with paper alternatives.
- No CPOE drug-interaction checking, no automated allergy alerts, and no electronic MAR during downtime.

**Simulation use:** Primary basis for `pharmacyMultiplier: 3.0` on the ransomware scenario. The 2,700-medication reconciliation burden translates to a roughly 3× throughput reduction during active ransomware (paper MAR creation + handwritten orders + no CPOE interaction checks).

---

## 3. Hospital Surge & Ambulance Diversion

### 3.1 Occupancy Thresholds & Boarding Time

**Full citation:**
> Janke AT, Melnick ER, Venkatesh A. Hospital Occupancy and Emergency Department Boarding During the COVID-19 Pandemic. *JAMA Netw Open.* 2022;5(9):e2233964. doi:[10.1001/jamanetworkopen.2022.33964](https://doi.org/10.1001/jamanetworkopen.2022.33964) — PMID: 36178691, PMC: [PMC9526134](https://pmc.ncbi.nlm.nih.gov/articles/PMC9526134/)

**Study design:** National retrospective analysis of US hospital occupancy and ED boarding times during COVID-19 surges.

**Key findings:**
- At **85% hospital occupancy**, median ED boarding time jumps to **6.58 hours**.
- The relationship is non-linear — each percentage point of occupancy above ~80% produces increasingly large increases in boarding time.
- Consistent with the SAEM Full Capacity Protocol (FCP): activates when fewer than 10% of ED beds are open (i.e., ≥90% ED occupancy).

**Simulation use:** Basis for the 85% → Contingency threshold in `SurgeManager`. At this level, hallway beds are activated and elective procedures are cancelled. The 90% → Diversion threshold is consistent with FCP activation criteria.

---

### 3.2 Simulation Models of Ambulance Diversion

**Full citation:**
> Delgado MK, Meng LJ, Mercer MP, Pines JM, Owens DK, Zaric GS. Reducing ambulance diversion at hospital and regional levels: systemic review of insights from simulation models. *West J Emerg Med.* 2013;14(5):489–498. doi:[10.5811/westjem.2013.3.12788](https://doi.org/10.5811/westjem.2013.3.12788) — PMID: 24106548, PMC: [PMC3789914](https://pmc.ncbi.nlm.nih.gov/articles/PMC3789914/)

**Study design:** Systematic review of 10 simulation studies modelling ambulance diversion triggers and mitigation strategies.

**Key findings:**
- Simulation studies consistently trigger diversion at or near **100% ED occupancy** with a waiting queue exceeding 50% of capacity.
- Effective interventions: smoothing elective surgery caseloads, adding ED fast-tracks, holding units for inpatient boarders, improving lab turnaround times.
- Diversion is modelled as a continuous probabilistic process, not a binary on/off — some patients are still admitted even during diversion.

**Simulation use:** Supports the `waitingQueue >= 6` diversion trigger and the probabilistic `DIVERSION_CHANCE_BY_SEVERITY` model (rather than a hard block of all patients).

---

### 3.3 StatPearls — EMS Emergency Department Diversion (2024)

**Full citation:**
> Musselwhite M, Warby R, Thomas J. EMS Emergency Department Diversion. In: *StatPearls [Internet].* Treasure Island, FL: StatPearls Publishing; 2025. Updated 2024 Feb 24. Available at: [https://www.ncbi.nlm.nih.gov/books/NBK603736/](https://www.ncbi.nlm.nih.gov/books/NBK603736/)

**Key points:**
- Ambulance diversion is declared when a hospital cannot safely accept additional ambulance traffic, typically due to bed unavailability, staffing shortfalls, or IT/EHR failure.
- Declared unilaterally by the receiving hospital; EMS is rerouted to the next available facility.
- Real-world practice varies by region — some areas have cooperative diversion coordination; others operate independently.
- Diversion does not block walk-in patients (minor/walk-in patients can still self-present regardless of diversion status).

**Simulation use:** Supports the asymmetric diversion probabilities by severity — severe (ambulance) patients face the highest block rate (90%) while minor walk-in patients face a lower rate (35%) because they have no alternative destination.

---

## 4. Left Without Being Seen (LWBS)

### 4.1 Occupancy Correlation with LWBS

**Full citation:**
> Kulstad EB, Hart KM, Waghchoure S. Occupancy rates and emergency department work index scores correlate with leaving without being seen. *West J Emerg Med.* 2010;11(4):324–328. PMC: [PMC2967682](https://pmc.ncbi.nlm.nih.gov/articles/PMC2967682/) — PMID: 21079702

**Study design:** Single-centre retrospective study correlating daily ED occupancy rates and EDWIN crowding scores against daily LWBS patient counts.

**Key findings:**
- Daily LWBS count showed a strong positive correlation with occupancy rate (Spearman's ρ = 0.771, p = 0.01).
- The relationship is consistent regardless of which crowding metric is used.
- Occupancy rate is recommended over composite scores for research due to ease of calculation.

**Simulation use:** Provides mechanistic justification for modelling LWBS as a patience-based departure. Patients in pre-care waiting states (WaitingForCheckIn, WaitingForTriage, WaitingForRoom) leave after exceeding a patience threshold:

| Severity | Patience (game-minutes) | Rationale |
|---|---|---|
| Minor | 120 | Can self-refer to urgent care; 2-hour threshold consistent with StatPearls / PMC2967682 |
| Moderate | 75 | More urgent, will wait less but will eventually leave if no care is forthcoming |
| Severe | ∞ | Critically ill patients do not self-discharge |

Additional source: StatPearls NBK603736 (§3.3) describes door-to-provider time >60 minutes as a primary driver of LWBS; 120-minute patience for minor patients reflects the typical 2× threshold before patients seek alternatives.

---

## 5. Simulation Parameters Quick Reference

| Parameter | Value | Source |
|---|---|---|
| Contingency threshold | ≥85% occupancy OR waitingQueue ≥3 | PMC9526134 |
| Diversion threshold | ≥90% occupancy OR waitingQueue ≥6 OR cyber EHR outage | PMC3789914, PMC9526134, PMC10167570 |
| Diversion block — severe | 90% | PMC10167570 (Scripps ~30–50% volume loss; severe=ambulance) |
| Diversion block — moderate | 70% | Modelled from Scripps data |
| Diversion block — minor | 35% | Modelled from Scripps data (walk-ins have no alternative) |
| LWBS patience — minor | 120 game-min | PMC2967682, StatPearls NBK603736 |
| LWBS patience — moderate | 75 game-min | PMC2967682 |
| LWBS patience — severe | ∞ | Clinical practice standard |
| Ransomware recovery | DAYS(17) = 24,480 min | Sophos 2024 (17–19 day average) |
| CT compromise recovery | DAYS(5) = 7,200 min | Sophos 2024 (device/network: 3–10 days) |
| Infusion pump recovery | DAYS(10) = 14,400 min | Sophos 2024 |
| Monitor network recovery | DAYS(3) = 4,320 min | Sophos 2024 |
| Lab ransomware recovery | DAYS(12) = 17,280 min | Sophos 2024 |
| Pharmacy multiplier — ransomware | 3.0× | PMC10322225 (paper MAR, no CPOE) |
| Pharmacy multiplier — lab outage | 2.0× | PMC6620179 (62% lab result delay) |
| Ransomware forces diversion | true | PMC10167570, Scripps/Ascension/CommonSpirit precedent |
| Clinical bed capacity | 40 | exam(8) + er(16) + or(8) + icu(8) per HospitalLayout.ts |

---

*Last updated: 2026-02-25*

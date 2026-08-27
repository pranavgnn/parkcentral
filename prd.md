**Product Requirements Document: Smart City Parking Reservation Platform**

**Document Status:** MVP Final

**Target Event:** Smart India Hackathon (SIH)

---

### 1. Executive Summary

Urban drivers frequently face uncertainty when searching for parking, leading to increased traffic congestion and wasted time. Conversely, parking lot managers struggle to optimize the utilization of their available spaces. This platform aims to resolve these inefficiencies by establishing an app-allocated reservation ecosystem. The solution allows drivers to discover and secure parking spots via a time-bound "soft-lock" system, while providing parking managers with a streamlined interface to manage their dedicated app-inventory and process arrivals.

### 2. User Personas

* **Persona A: The Urban Driver**
* **Objective:** Find and secure guaranteed parking near a specific destination without hassle.
* **Pain Points:** Arriving at a destination only to find parking full; poor network connectivity in basement parking lots.


* **Persona B: The Parking Space Manager**
* **Objective:** Monetize a specific subset of their parking inventory by dedicating it to app users.
* **Pain Points:** Complex legacy management software; dealing with drivers who reserve but fail to show up.



### 3. Scope and Assumptions (MVP)

To ensure a viable and focused prototype for the hackathon, the following boundary conditions apply:

* **App-Allocated Inventory Only:** The platform will not manage the manager's entire physical parking lot. Managers will only register a specific number of virtual slots dedicated to the application.
* **Standardized Sizing:** Physical dimensions are abstracted into three tiers to minimize friction: 2-Wheeler (2W), Compact, and SUV.
* **No Self-Checkout:** Drivers cannot end their own parking sessions. Checkout is strictly the responsibility of the manager to prevent abuse.
* **Manager Liability:** If a manager neglects to mark a departed vehicle as vacant, the slot remains occupied in the system, resulting in a loss of potential business for that manager. The platform accepts this as a natural market penalty rather than a system flaw.

### 4. Functional Requirements

#### 4.1 Driver Application (Mobile-First WebApp)

* **Authentication:** Users shall log in securely using `better-auth`.
* **Vehicle Profile Management:** Users shall be able to add, edit, or remove vehicles from their account. Each vehicle must require a license plate and a designated tier (2W, Compact, SUV).
* **Geolocation & Discovery:** The application shall utilize device location to display nearby participating parking lots, filtered by the availability of the user's selected vehicle tier.
* **Soft-Lock Reservation:**
* The system shall calculate an Estimated Time of Arrival (ETA) based on location.
* Users can initiate a "soft-lock" on a slot, reserving it for a duration of `ETA + Standard Leeway`.


* **Offline Validation (QR Code):** Upon successful reservation, the application shall generate a local QR code containing the booking payload. This ensures drivers can present their reservation even in subterranean dead-zones without cellular reception.

#### 4.2 Manager Application (Tablet/Desktop WebApp)

* **Authentication & Authorization:** Role-based login ensuring only authorized personnel can manage inventory.
* **Inventory Configuration:** Managers shall be able to define their app-allocated inventory by adding or removing virtual parking slots and assigning a vehicle tier to each.
* **Check-In Operations:** Managers must be able to scan a driver's QR code or manually verify a license plate to transition a slot's status from "Soft-Locked" to "Occupied."
* **Check-Out Operations:** Managers must manually transition a slot from "Occupied" to "Vacant" when a vehicle departs, immediately returning the slot to the global discovery pool.

### 5. Edge Case Handling & Business Logic

* **The "No-Show" (Ghost Bookings):**
* **Logic:** If a driver fails to arrive within the `ETA + Leeway` window, the reservation expires.
* **Implementation:** The system shall utilize "lazy evaluation." Instead of running expensive background cron jobs, the database query executed during the discovery phase will simply treat any soft-locked reservation with a past expiration timestamp as a vacant, available slot.


* **Network Dead-Zones (Basements):**
* **Logic:** The system must function during the critical check-in phase regardless of driver connectivity.
* **Implementation:** The driver app caches the QR code locally upon generation. The manager's terminal (typically located at the entrance where networks are available) acts as the source of truth for finalizing the transaction.


* **Concurrent Booking Attempts:**
* **Logic:** Prevent two drivers from soft-locking the final available slot simultaneously.
* **Implementation:** The backend shall utilize optimistic concurrency control during the reservation transaction. If the targeted virtual slot is successfully updated, the booking proceeds; otherwise, an error is returned to the subsequent driver.



### 6. Technical Architecture

* **Deployment Structure:** Multi-repository architecture ensuring isolated development environments for the Driver WebApp and Manager WebApp, converging on a shared database.
* **Database:** PostgreSQL.
* **ORM:** Drizzle
* **Environments:**
* Local Development: Docker Compose.
* Production Environment: NeonDB.


* **Authentication Protocol:** `better-auth` handling cross-application sessions and role verification.

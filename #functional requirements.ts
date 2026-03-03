// #functional requirements:
// #Design a Parking Lot system that supports parking and unparking of vehicles.

// #Requirements

// #Parking lot has multiple floors

// #Each floor has parking spots

// #Vehicle types: BIKE, CAR, TRUCK

// #Spot types compatible with vehicle types

// #Generate a ticket on parking   
// #Free the spot on unpark

// #Services - ParkingSpotService, ParkingService


enum VehicleType {BIKE, CAR, TRUCK}
enum SpotType {BIKE, CAR, TRUCK}
enum TicketStatus {ACTIVE, CLOSED}

class Vehicle {
    constructor(
        public number: string,
        public type: VehicleType
    ) {}
}

class ParkingSpot {
    constructor(
        public id: string,
        public type: SpotType,
        public  isFree: boolean,
    ) {}
}

export class Floor {
   constructor(
       public id: string,
       public spots: ParkingSpot[]
   ) {}
}


class Tickets {
    constructor(
        public id: string,
        public vehicle: Vehicle,
        public spot: ParkingSpot,
        public status: TicketStatus = TicketStatus.ACTIVE
    ) {}
}

class ParkingLot {
    floors : Floor[] = [];
    activeTickets = new Map<string, Tickets>();

    park(vehicle: Vehicle) : Tickets {
        for (const floor of this.floors) {
            const spot = floor
        }
    }
}
import { apiClient } from "./client";

export interface DriverItem {
  id?: string;
  _id?: string;
  name: string;
  phone: string;
  vehicleType: "cab" | "suv" | "bus_20_plus";
  vehicleNumber?: string;
  seatCapacity: number;
  vehicleBrand?: string;
  vehicleModel?: string;
  photoFileId?: string;
  driverToken: string;
  status: "active" | "inactive";
}

export interface TransportTripItem {
  id?: string;
  _id?: string;
  legType: "arrival_pickup" | "hotel_to_event" | "home_to_event_bus" | "return_to_hotel" | "departure_drop";
  driverId: string;
  driverName: string;
  driverPhone: string;
  vehicleType: string;
  vehicleNumber?: string;
  seatCapacity: number;
  guestCount: number;
  pickupLocation: string;
  dropLocation: string;
  landingOrScheduledAt: string;
  dispatchAt: string;
  estimatedDropAt: string;
  bufferEndAt: string;
  status: "scheduled" | "picked_up" | "dropped" | "cancelled";
  pickedUpAt?: string;
  droppedAt?: string;
  guestConfirmedPickupAt?: string;
  guestConfirmedDropAt?: string;
  /** Whether each assigned guest received the driver's details on WhatsApp. */
  notifications?: Array<{ eventGuestId: string; guestName: string; status: "sent" | "not_sent"; reason?: string }>;
  eventGuestIds?: Array<{ _id?: string; id?: string; guestId?: { name?: string; mobile?: string; city?: string } }>;
}

export interface HotelRoomItem {
  id?: string;
  _id?: string;
  hotelName: string;
  roomNumber: string;
  capacity: 2 | 3;
  assignedPax: number;
  guestConfirmedAt?: string;
  guestConfirmedByName?: string;
  roomType?: string;
  checkInAt?: string;
  /** The number was made up by auto-arrange and must be replaced before sending. */
  placeholderNumber?: boolean;
  notifications?: TransportTripItem["notifications"];
  assignedGuestIds?: Array<{ _id?: string; id?: string; guestId?: { name?: string; mobile?: string } }>;
}

export interface LogisticsOverview {
  drivers: DriverItem[];
  trips: TransportTripItem[];
  rooms: HotelRoomItem[];
  requirements: Array<{
    id?: string;
    _id?: string;
    eventGuestId?: { _id?: string; id?: string; guestId?: { name?: string; mobile?: string; city?: string } };
    accommodationStatus?: string;
    transportStatus?: string;
    returnTransportChoice?: string;
    reachedHomeAt?: string;
    departureNotificationSentAt?: string;
    departureDropRequested?: boolean;
    departureDropTime?: string;
    departureDropLocation?: string;
  }>;
}

export const logisticsApi = {
  getOverview: (eventId: string) =>
    apiClient.get<LogisticsOverview>(`/api/v1/logistics/overview?eventId=${encodeURIComponent(eventId)}`),
  createDriver: (payload: {
    eventId: string;
    name: string;
    phone: string;
    vehicleType: "cab" | "suv" | "bus_20_plus";
    vehicleNumber?: string;
    vehicleBrand?: string;
    vehicleModel?: string;
    seatCapacity: number;
  }) => apiClient.post<DriverItem>("/api/v1/logistics/drivers", payload),
  uploadDriverPhoto: (driverId: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return apiClient.upload<DriverItem>(`/api/v1/logistics/drivers/${driverId}/photo`, form);
  },
  resendDriverDetails: (tripId: string) =>
    apiClient.post<NonNullable<TransportTripItem["notifications"]>>(`/api/v1/logistics/trips/${tripId}/notify`),
  createTrip: (payload: {
    eventId: string;
    legType: TransportTripItem["legType"];
    driverId: string;
    eventGuestIds: string[];
    guestCount: number;
    pickupLocation: string;
    dropLocation: string;
    landingOrScheduledAt: string;
    estimatedDurationMinutes?: number;
    notes?: string;
  }) => apiClient.post<TransportTripItem>("/api/v1/logistics/trips", payload),
  autoArrangeRooms: (payload: {
    eventId: string;
    hotelName: string;
    eventGuestIds: string[];
    totalPax: number;
    sharingMode: "2_per_room" | "3_per_room_if_comfortable";
    roomPrefix?: string;
  }) => apiClient.post<{ pattern: string; rooms: HotelRoomItem[] }>("/api/v1/logistics/rooms/auto-arrange", payload),
  updateRoom: (roomId: string, payload: { hotelName?: string; roomNumber?: string; roomType?: string; checkInAt?: string | null }) =>
    apiClient.patch<HotelRoomItem>(`/api/v1/logistics/rooms/${roomId}`, payload),
  allocateRoom: (roomId: string, payload: { eventGuestIds: string[]; paxCount?: number }) =>
    apiClient.post<HotelRoomItem>(`/api/v1/logistics/rooms/${roomId}/allocate`, payload),
  sendRoomDetails: (roomId: string) =>
    apiClient.post<NonNullable<TransportTripItem["notifications"]>>(`/api/v1/logistics/rooms/${roomId}/notify`),
  sendDeparturePrompts: (payload: { eventId: string; eventGuestIds?: string[] }) =>
    apiClient.post<{ prompted: number }>("/api/v1/logistics/departure-prompts", payload),
};

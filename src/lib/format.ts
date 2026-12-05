import type { Slot } from './types';

/** Seats still sellable (capacity minus booked and held). Never negative. */
export function seatsLeft(slot: Slot): number {
  if (slot.status === 'cancelled_weather') return 0;
  return Math.max(0, slot.capacity - slot.bookedSeats - slot.heldSeats);
}

/**
 * Formats whole rupees with Indian digit grouping, e.g. 125000 -> "₹1,25,000".
 * Hand-rolled instead of Intl so server and browser output are identical.
 */
export function formatInr(amount: number): string {
  const digits = Math.round(Math.abs(amount)).toString();
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const grouped = rest
    ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${last3}`
    : last3;
  return `${amount < 0 ? '-' : ''}₹${grouped}`;
}

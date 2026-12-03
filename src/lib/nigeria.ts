/**
 * The states orders can be delivered to, Lagos and Abuja first because they
 * carry most of the volume.
 *
 * This list is also inlined in DeliveryFeesPage, MarketingPage and OrdersPage;
 * those predate this file and are left alone deliberately rather than changed
 * without being asked. New code should import from here.
 */
export const NIGERIAN_STATES = [
  'Lagos', 'Abuja', 'Rivers', 'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa',
  'Benue', 'Borno', 'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'Gombe', 'Imo',
  'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Nasarawa', 'Niger', 'Ogun',
  'Ondo', 'Osun', 'Oyo', 'Plateau', 'Sokoto', 'Taraba', 'Yobe', 'Zamfara',
] as const

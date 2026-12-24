/*
 * The browsers' own push services: the only addresses a push may go to. A student's browser hands its address in, and our
 * server later sends a request there, so any other address is refused when it is kept and again before sending.
 * The same rule stands in the database (push_subscriptions_endpoint_host, with the sources): change both together.
 */
const PUSH_ENDPOINT = /^https:\/\/(fcm\.googleapis\.com|jmt[0-9]{1,3}\.google\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)\/[!-~]+$/;

export const isPushEndpoint = (endpoint: string) => PUSH_ENDPOINT.test(endpoint);

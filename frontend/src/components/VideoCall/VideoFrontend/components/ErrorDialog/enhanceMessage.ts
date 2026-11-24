// This function is used to provide error messages to the user that are
// different than the error messages provided by the SDK.
// AI assistance: changed with Claude Code, prompted by Kush, from Twilio's to Agora's error codes.
export default function enhanceMessage(message = '', code?: string | number) {
  switch (code) {
    case 'CAN_NOT_GET_GATEWAY_SERVER': // Agora refused the App ID or the token
    case 'INVALID_PARAMS':
      return message + '. Please make sure the Agora App ID and certificate are set correctly.';
    default:
      return message;
  }
}

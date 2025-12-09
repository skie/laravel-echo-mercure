/**
 * UMD wrapper to expose classes on window object
 * This ensures backward compatibility with original code
 */
import { MercureConnector, MercureChannel, MercurePrivateChannel } from './index.js';

if (typeof window !== 'undefined') {
    window.MercureConnector = MercureConnector;
    window.MercureChannel = MercureChannel;
    window.MercurePrivateChannel = MercurePrivateChannel;
}

export { MercureConnector, MercureChannel, MercurePrivateChannel };


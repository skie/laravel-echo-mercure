/**
 * Mercure Private Channel Implementation
 *
 * Extends MercureChannel for private channels.
 * Currently same as regular channel, but kept separate for future enhancements.
 */
import { MercureChannel } from './mercure-channel.js';

export class MercurePrivateChannel extends MercureChannel {
    /**
     * Create a new Mercure private channel instance.
     *
     * @param {MercureConnector} connector - Connector instance
     * @param {string} name - Channel name (with or without private- prefix)
     */
    constructor(connector, name) {
        const channelName = name.startsWith('private-') ? name : `private-${name}`;
        super(connector, channelName);
    }
}


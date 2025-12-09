/**
 * Mercure Channel Implementation
 *
 * Handles event listeners and routing for a single channel.
 * Standalone implementation compatible with official Laravel Echo.
 */
export class MercureChannel {
    /**
     * Create a new Mercure channel instance.
     *
     * @param {MercureConnector} connector - Connector instance
     * @param {string} name - Channel name
     */
    constructor(connector, name) {
        this.connector = connector;
        this.name = name;
        this.isSubscribed = false;
        this.listeners = {};
        this.subscribedCallbacks = [];
        this.errorCallbacks = [];
    }

    /**
     * Listen for an event on the channel.
     *
     * @param {string} event - Event name
     * @param {Function} callback - Callback function
     * @return {MercureChannel}
     */
    listen(event, callback) {
        if (!this.listeners[event]) {
            this.listeners[event] = [];
        }
        this.listeners[event].push(callback);

        if (!this.isSubscribed) {
            this.connector.subscribe(this.name);
        }

        return this;
    }

    /**
     * Listen for all events on the channel.
     *
     * @param {Function} callback - Callback function
     * @return {MercureChannel}
     */
    listenToAll(callback) {
        return this.listen('*', callback);
    }

    /**
     * Listen for a whisper event on the channel instance.
     * (Echo compatibility method)
     *
     * @param {string} event - Event name
     * @param {Function} callback - Callback function
     * @return {MercureChannel}
     */
    listenForWhisper(event, callback) {
        return this.listen('.client-' + event, callback);
    }

    /**
     * Stop listening for a whisper event.
     * (Echo compatibility method)
     *
     * @param {string} event - Event name
     * @param {Function} callback - Optional callback to remove
     * @return {MercureChannel}
     */
    stopListeningForWhisper(event, callback) {
        return this.stopListening('.client-' + event, callback);
    }

    /**
     * Listen for notifications.
     * (Echo compatibility method)
     *
     * @param {Function} callback - Callback function
     * @return {MercureChannel}
     */
    notification(callback) {
        return this.listen('.Illuminate\\Notifications\\Events\\BroadcastNotificationCreated', callback);
    }

    /**
     * Stop listening for an event.
     *
     * @param {string} event - Event name
     * @param {Function} callback - Optional callback to remove
     * @return {MercureChannel}
     */
    stopListening(event, callback) {
        if (this.listeners[event]) {
            if (callback) {
                this.listeners[event] = this.listeners[event].filter(cb => cb !== callback);
            } else {
                delete this.listeners[event];
            }
        }
        return this;
    }

    /**
     * Register callback for subscription success.
     *
     * @param {Function} callback - Callback function
     * @return {MercureChannel}
     */
    subscribed(callback) {
        this.subscribedCallbacks.push(callback);

        if (this.isSubscribed) {
            callback();
        }

        return this;
    }

    /**
     * Register callback for errors.
     *
     * @param {Function} callback - Callback function
     * @return {MercureChannel}
     */
    error(callback) {
        this.errorCallbacks.push(callback);
        return this;
    }

    /**
     * Trigger event (called by connector).
     *
     * @param {string} eventName - Event name
     * @param {*} data - Event data
     */
    trigger(eventName, data) {
        if (this.listeners[eventName]) {
            this.listeners[eventName].forEach(callback => {
                try {
                    callback(data);
                } catch (error) {
                    console.error(`Error in channel listener for ${this.name}.${eventName}:`, error);
                }
            });
        }

        if (this.listeners['*']) {
            this.listeners['*'].forEach(callback => {
                try {
                    callback(eventName, data);
                } catch (error) {
                    console.error(`Error in wildcard listener for ${this.name}:`, error);
                }
            });
        }
    }

    /**
     * Trigger subscribed callbacks.
     *
     * @param {string} event - Event name ('subscribed')
     */
    triggerSubscribed(event) {
        if (event === 'subscribed') {
            this.subscribedCallbacks.forEach(callback => {
                try {
                    callback();
                } catch (error) {
                    console.error('Error in subscribed callback:', error);
                }
            });
        }
    }

    /**
     * Unsubscribe from channel.
     */
    unsubscribe() {
        this.isSubscribed = false;
    }
}


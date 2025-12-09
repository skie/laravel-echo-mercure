/**
 * Mercure Connector for Laravel Echo
 *
 * Implements Server-Sent Events (SSE) connection to Mercure Hub
 * with channel batching and event routing.
 *
 * Standalone implementation compatible with official Laravel Echo.
 */
import { MercureChannel } from './mercure-channel.js';
import { MercurePrivateChannel } from './mercure-private-channel.js';

export class MercureConnector {
    /**
     * Create a new Mercure connector instance.
     *
     * @param {Object} options - Connection options
     */
    constructor(options) {
        this.options = Object.assign({
            mercureUrl: '/.well-known/mercure',
            authEndpoint: '/broadcasting/auth',
            namespace: 'App.Events'
        }, options || {});

        if (options && options.mercure) {
            this.options.mercureUrl = options.mercure.url || this.options.mercureUrl;
        }

        if (options && options.authEndpoint) {
            this.options.authEndpoint = options.authEndpoint;
        }

        this.channels = {};

        this.eventSource = null;
        this.connected = false;

        this.pendingChannels = [];
        this.authTimeout = null;
        this.authPromise = null;

        this.eventSourceChannels = [];

        this.listeners = {};
    }

    /**
     * Connect to Mercure Hub.
     */
    connect() {
    }

    /**
     * Get a channel instance by name.
     *
     * @param {string} name - Channel name
     * @return {MercureChannel}
     */
    channel(name) {
        if (!this.channels[name]) {
            this.channels[name] = new MercureChannel(this, name);
        }
        return this.channels[name];
    }

    /**
     * Get a private channel instance by name.
     *
     * @param {string} name - Channel name (without private- prefix)
     * @return {MercurePrivateChannel}
     */
    privateChannel(name) {
        const channelName = `private-${name}`;
        if (!this.channels[channelName]) {
            this.channels[channelName] = new MercurePrivateChannel(this, channelName);
        }
        return this.channels[channelName];
    }

    /**
     * Get a presence channel instance by name.
     *
     * @param {string} name - Channel name (without presence- prefix)
     * @return {MercureChannel}
     */
    presenceChannel(name) {
        const channelName = `presence-${name}`;
        return this.channel(channelName);
    }

    /**
     * Subscribe to channel (batched).
     *
     * @param {string} channelName - Channel name
     * @return {Promise}
     */
    subscribe(channelName) {
        const channel = this.channels[channelName];
        if (channel && channel.isSubscribed) {
            return Promise.resolve();
        }

        if (!this.pendingChannels.includes(channelName)) {
            this.pendingChannels.push(channelName);
        }

        this.scheduleAuth();

        return this.authPromise || Promise.resolve();
    }

    /**
     * Schedule auth request (debounce to collect channels).
     */
    scheduleAuth() {
        if (this.authTimeout) {
            clearTimeout(this.authTimeout);
        }

        this.authTimeout = setTimeout(() => {
            this.requestAuth();
        }, 50);
    }

    /**
     * Request JWT token for pending channels.
     * Includes existing subscribed channels + new pending channels.
     *
     * @return {Promise}
     */
    async requestAuth() {
        if (this.authPromise) {
            return this.authPromise;
        }

        const existingChannels = this.eventSourceChannels || [];
        const newChannels = [...this.pendingChannels];
        const allChannels = [...new Set([...existingChannels, ...newChannels])];

        this.pendingChannels = [];

        this.authPromise = fetch(this.options.authEndpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRF-TOKEN': this.getCsrfToken()
            },
            credentials: 'include',
            body: JSON.stringify({
                channel_names: allChannels
            })
        })
        .then(response => {
            if (!response.ok) {
                throw new Error(`Auth failed: ${response.statusText}`);
            }
            return response.json();
        })
        .then(data => {
            this.updateEventSource(data.topics, data.token, allChannels);
            this.authPromise = null;
            return data;
        })
        .catch(error => {
            this.authPromise = null;
            console.error('Mercure auth error:', error);
            throw error;
        });

        return this.authPromise;
    }

    /**
     * Update or create EventSource connection.
     *
     * @param {Array<string>} topics - Mercure topics
     * @param {string} token - JWT token
     * @param {Array<string>} channels - Channel names
     */
    updateEventSource(topics, token, channels) {
        const channelsStr = channels.sort().join(',');
        const currentChannelsStr = (this.eventSourceChannels || []).sort().join(',');

        if (currentChannelsStr === channelsStr && this.eventSource) {
            channels.forEach(channelName => {
                if (this.channels[channelName] && !this.channels[channelName].isSubscribed) {
                    this.channels[channelName].isSubscribed = true;
                    this.channels[channelName].triggerSubscribed('subscribed');
                }
            });
            return;
        }

        if (this.eventSource) {
            this.eventSource.close();
            this.eventSource = null;
        }

        this.eventSourceChannels = [...channels];

        const url = new URL(this.options.mercureUrl, window.location.origin);
        this.eventSourceChannels.forEach(channelName => {
            url.searchParams.append('topic', channelName);
        });
        url.searchParams.append('authorization', token);

        this.eventSource = new EventSource(url.toString());
        this.setupEventSource();

        this.eventSourceChannels.forEach(channelName => {
            if (this.channels[channelName]) {
                this.channels[channelName].isSubscribed = true;
                this.channels[channelName].triggerSubscribed('subscribed');
            }
        });
    }

    /**
     * Setup EventSource event handlers.
     */
    setupEventSource() {
        this.eventSource.onopen = () => {
            this.connected = true;
            this.emit('connected');
        };

        this.eventSource.onerror = (error) => {
            this.connected = false;
            this.emit('error', error);
        };

        this.eventSource.onmessage = (event) => {
            this.handleMessage(event);
        };
    }

    /**
     * Handle incoming message from Mercure.
     *
     * @param {MessageEvent} event - EventSource message event
     */
    handleMessage(event) {
        try {
            const data = JSON.parse(event.data);

            const eventName = data.event;
            const payload = data.data;
            const messageChannel = data.channel;

            if (messageChannel && this.channels[messageChannel]) {
                const channel = this.channels[messageChannel];
                if (channel && channel.isSubscribed) {
                    channel.trigger(eventName, payload);
                }
            } else {
                this.eventSourceChannels.forEach(channelName => {
                    const channel = this.channels[channelName];
                    if (channel && channel.isSubscribed) {
                        channel.trigger(eventName, payload);
                    }
                });
            }
        } catch (error) {
            console.error('Error handling Mercure message:', error, event);
        }
    }

    /**
     * Get CSRF token.
     * (Echo compatibility method)
     *
     * @return {string}
     */
    getCsrfToken() {
        if (typeof window !== 'undefined' && window['Laravel'] && window['Laravel'].csrfToken) {
            return window['Laravel'].csrfToken;
        }

        const meta = document.querySelector('meta[name="csrf-token"]');
        return meta ? meta.getAttribute('content') : '';
    }

    /**
     * CSRF token getter (Echo compatibility).
     *
     * @return {string|null}
     */
    csrfToken() {
        return this.getCsrfToken();
    }

    /**
     * Emit event (for connection status).
     *
     * @param {string} event - Event name
     * @param {*} data - Event data
     */
    emit(event, data) {
        if (this.listeners[event]) {
            this.listeners[event].forEach(callback => {
                try {
                    callback(data);
                } catch (error) {
                    console.error('Error in event listener:', error);
                }
            });
        }
    }

    /**
     * Add event listener.
     *
     * @param {string} event - Event name
     * @param {Function} callback - Callback function
     */
    on(event, callback) {
        if (!this.listeners[event]) {
            this.listeners[event] = [];
        }
        this.listeners[event].push(callback);
    }

    /**
     * Remove event listener.
     *
     * @param {string} event - Event name
     * @param {Function} callback - Callback function
     */
    off(event, callback) {
        if (this.listeners[event]) {
            this.listeners[event] = this.listeners[event].filter(cb => cb !== callback);
        }
    }

    /**
     * Leave the given channel.
     *
     * @param {string} name - Channel name
     */
    leaveChannel(name) {
        if (this.channels[name]) {
            this.channels[name].unsubscribe();
            delete this.channels[name];
        }
    }

    /**
     * Get the socket ID for the connection.
     *
     * @return {string|null}
     */
    socketId() {
        return this.connected ? 'mercure-connection' : null;
    }

    /**
     * Disconnect.
     */
    disconnect() {
        if (this.eventSource) {
            this.eventSource.close();
            this.eventSource = null;
        }
        this.connected = false;
        this.emit('disconnected');
    }
}


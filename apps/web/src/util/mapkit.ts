import { fetchClient } from '../api';

const MAPKIT_SCRIPT_URL = 'https://cdn.apple-mapkit.com/mk/5.x.x/mapkit.js';

let mapkitScriptLoad: Promise<void> | undefined;
let mapkitLoad: Promise<void> | undefined;

export async function fetchMapkitToken(): Promise<string> {
    const { data, response } = await fetchClient.GET('/mapkit-token');
    if (data === undefined) {
        throw new Error(`Failed to fetch MapKit token (${response.status})`);
    }
    return data.token;
}

function loadMapkitScript(): Promise<void> {
    mapkitScriptLoad ??= new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = MAPKIT_SCRIPT_URL;
        script.crossOrigin = 'anonymous';
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('Failed to load MapKit JS'));
        document.head.appendChild(script);
    }).catch((error) => {
        // Don't cache the failure, so a later call can retry loading the script.
        mapkitScriptLoad = undefined;
        throw error;
    });
    return mapkitScriptLoad;
}

// A custom mapkit-react loader. The library's default loader does not refresh the token
// after expiring, so we install our own `authorizationCallback` for mapkit js instead.
// It will call this function whenever it needs a new token.
//
// Note that this can be optimized after this pr for mapkit-react passes:
// https://github.com/Nicolapps/mapkit-react/pull/84
export function loadMapkit(): Promise<void> {
    mapkitLoad ??= Promise.all([loadMapkitScript(), fetchMapkitToken()])
        .then(([, initialToken]) => {
            let token: string | null = initialToken;
            mapkit.init({
                authorizationCallback: (done) => {
                    if (token !== null) {
                        done(token);
                        token = null;
                    } else {
                        fetchMapkitToken()
                            .then(done)
                            .catch((error) => console.error('Failed to fetch a MapKit token', error));
                    }
                },
            });
        })
        .catch((error) => {
            // Don't cache the failure, so a later call can retry initializing MapKit.
            mapkitLoad = undefined;
            throw error;
        });
    return mapkitLoad;
}

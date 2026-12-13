// Isolated qualification entry; not a product UI or runtime integration.
import {verifyBrowserLabLicense,evaluateBrowserLabUsage} from './browser-verifier.mjs';
Object.assign(globalThis,{verifyBrowserLabLicense,evaluateBrowserLabUsage});

export namespace browsers {
	
	export class Browser {
	    id: string;
	    name: string;
	    path: string;
	
	    static createFrom(source: any = {}) {
	        return new Browser(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.path = source["path"];
	    }
	}

}

export namespace installer {
	
	export class State {
	    kind: string;
	    baseUrl: string;
	    version: string;
	    detail: string;
	
	    static createFrom(source: any = {}) {
	        return new State(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.baseUrl = source["baseUrl"];
	        this.version = source["version"];
	        this.detail = source["detail"];
	    }
	}

}

export namespace main {
	
	export class Diagnosis {
	    reach: string;
	    address: string;
	
	    static createFrom(source: any = {}) {
	        return new Diagnosis(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.reach = source["reach"];
	        this.address = source["address"];
	    }
	}
	export class ExportLabels {
	    title: string;
	    fileKind: string;

	    static createFrom(source: any = {}) {
	        return new ExportLabels(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.fileKind = source["fileKind"];
	    }
	}
	export class ExportOutcome {
	    state: string;
	    problem: string;
	    path: string;
	    bytes: number;
	    detail: string;

	    static createFrom(source: any = {}) {
	        return new ExportOutcome(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.state = source["state"];
	        this.problem = source["problem"];
	        this.path = source["path"];
	        this.bytes = source["bytes"];
	        this.detail = source["detail"];
	    }
	}
	export class InstallOutcome {
	    baseUrl: string;
	    port: number;
	    dataDir: string;
	    userCanControlIt: boolean;
	    refused: string;
	
	    static createFrom(source: any = {}) {
	        return new InstallOutcome(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.baseUrl = source["baseUrl"];
	        this.port = source["port"];
	        this.dataDir = source["dataDir"];
	        this.userCanControlIt = source["userCanControlIt"];
	        this.refused = source["refused"];
	    }
	}
	export class SyncLive {
	    asked: boolean;
	    connected: boolean;
	    lastSyncAt: string;
	    lastError: string;
	
	    static createFrom(source: any = {}) {
	        return new SyncLive(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.asked = source["asked"];
	        this.connected = source["connected"];
	        this.lastSyncAt = source["lastSyncAt"];
	        this.lastError = source["lastError"];
	    }
	}
	export class Settings {
	    hasPayload: boolean;
	    asked: boolean;
	    installed: boolean;
	    port: number;
	    dataDir: string;
	    extensionDir: string;
	    version: string;
	    syncConfigured: boolean;
	    hasStoredCredential: boolean;
	    syncHost: string;
	    syncDb: string;
	    syncLive: SyncLive;
	    secretInConfig: boolean;
	    browsers: browsers.Browser[];
	    storeUrl: string;
	    chapterBrowser: string;
	    chapterBrowserKnown: boolean;
	    problem: string;
	
	    static createFrom(source: any = {}) {
	        return new Settings(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.hasPayload = source["hasPayload"];
	        this.asked = source["asked"];
	        this.installed = source["installed"];
	        this.port = source["port"];
	        this.dataDir = source["dataDir"];
	        this.extensionDir = source["extensionDir"];
	        this.version = source["version"];
	        this.syncConfigured = source["syncConfigured"];
	        this.hasStoredCredential = source["hasStoredCredential"];
	        this.syncHost = source["syncHost"];
	        this.syncDb = source["syncDb"];
	        this.syncLive = this.convertValues(source["syncLive"], SyncLive);
	        this.secretInConfig = source["secretInConfig"];
	        this.browsers = this.convertValues(source["browsers"], browsers.Browser);
	        this.storeUrl = source["storeUrl"];
	        this.chapterBrowser = source["chapterBrowser"];
	        this.chapterBrowserKnown = source["chapterBrowserKnown"];
	        this.problem = source["problem"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class SyncOutcome {
	    problem: string;
	    settled: boolean;
	    connected: boolean;
	    lastError: string;
	    usesSrv: boolean;
	    converted: boolean;
	    host: string;
	    secretInConfig: boolean;
	    reach: string;
	
	    static createFrom(source: any = {}) {
	        return new SyncOutcome(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.problem = source["problem"];
	        this.settled = source["settled"];
	        this.connected = source["connected"];
	        this.lastError = source["lastError"];
	        this.usesSrv = source["usesSrv"];
	        this.converted = source["converted"];
	        this.host = source["host"];
	        this.secretInConfig = source["secretInConfig"];
	        this.reach = source["reach"];
	    }
	}
	export class UpdateStatus {
	    state: string;
	    current: string;
	    latest: string;
	    dismissed: string;
	    problem: string;
	    selfUpdate: boolean;
	    ready: boolean;

	    static createFrom(source: any = {}) {
	        return new UpdateStatus(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.state = source["state"];
	        this.current = source["current"];
	        this.latest = source["latest"];
	        this.dismissed = source["dismissed"];
	        this.problem = source["problem"];
	        this.selfUpdate = source["selfUpdate"];
	        this.ready = source["ready"];
	    }
	}

}


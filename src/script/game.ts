import { reactive } from 'vue';

import Deck from '@/pages/deck/deck';
import recognizer from '@/pages/deck/recognizer';
import { LOCATION } from '@/pages/duel/ygo-protocol/network';

import { fetch } from './tauri';
import * as CONSTANT from './constant';
import Card from './card';
import LFList from './lflist';
import invoke from './invoke';
import voice from './voice';
import { I18N_KEYS } from './language/i18n';
import Zh_CN from './language/Zh-CN';
import Zh_TW from './language/Zh-TW';
import En_US from './language/En-US';
import Ja_JP from './language/Ja-JP';
import Ko_KR from './language/Ko-KR';
import YGOPRO_STR from './language/string';
import listenner from './listen';
import { Spine } from './invoke/type';

const track = async <T>(promise : Promise<T>): Promise<T> => {
	const result = await promise;
	listenner.emit('progress', 1);
	return result;
};

class Game {
	system :  Map<string, Map<string, string | number | boolean | Array<string>>> = new Map();
	textures : Map<string, Map<string | number, string | [string, string]>> = new Map();
	strings : Map<string, Map<number, string>> = new Map();
	servers : Map<string, string> = new Map();
	lflist : Map<string, LFList> = new Map;
	model : Map<string, string> = new Map();
	cards : Map<number, Card> = new Map;
	avatars : Array<string> = new Array();
	version = '';
	max_card_id = 0x0fffffff;
	max_string_id = 2047;
	unknown : Card = Card.default();
	back : Card = Card.default();

	init = async () : Promise<boolean> => {
		try {
			if (!await invoke.game.init())
				return false;
			listenner.emit('started', 17);
			const [
				sounds,
				textures,
				cards,
				systems,
				servers,
				lflist,
				strings,
				room,
				info,
				hash,
				version
			] = await Promise.all([
				track(invoke.game.get_sound()),
				track(invoke.game.get_textures()),
				track(invoke.game.get_cards()),
				track(invoke.game.get_system()),
				track(invoke.game.get_server()),
				track(invoke.game.get_lflist()),
				track(invoke.game.get_strings()),
				track(invoke.game.get_room()),
				track(invoke.game.get_info(this.get.system(CONSTANT.KEYS.I18N) as string | undefined)),
				track(invoke.game.get_hash()),
				track(invoke.game.version())
			]);
			this.version = version;
			this.system.set(CONSTANT.KEYS.STRING, systems.string);
			this.system.set(CONSTANT.KEYS.BOOL, systems.bool);
			this.system.set(CONSTANT.KEYS.NUMBER, systems.number);
			this.system.set(CONSTANT.KEYS.ARRAY, systems.array);
			listenner.emit('progress', 1);

			this.strings.set(CONSTANT.KEYS.SYSTEM, strings.system);
			this.strings.set(CONSTANT.KEYS.VICTORY, strings.victory);
			this.strings.set(CONSTANT.KEYS.COUNTER, strings.counter);
			this.strings.set(CONSTANT.KEYS.SETCODE, strings.setname);
			this.strings.set(CONSTANT.KEYS.OT, new Map(info.ot));
			this.strings.set(CONSTANT.KEYS.ATTRIBUTE, new Map(info.attribute));
			this.strings.set(CONSTANT.KEYS.CATEGORY, new Map(info.category));
			this.strings.set(CONSTANT.KEYS.LINK, new Map(info.link));
			this.strings.set(CONSTANT.KEYS.RACE, new Map(info.race));
			this.strings.set(CONSTANT.KEYS.TYPE, new Map(info.types));
			listenner.emit('progress', 1);

			this.textures.set(CONSTANT.KEYS.OT, textures.ot);
			this.textures.set(CONSTANT.KEYS.ATTRIBUTE, textures.attribute);
			this.textures.set(CONSTANT.KEYS.CATEGORY, textures.category);
			this.textures.set(CONSTANT.KEYS.RACE, textures.race);
			this.textures.set(CONSTANT.KEYS.TYPE, textures.types);
			this.textures.set(CONSTANT.KEYS.LINK, textures.link);
			this.textures.set(CONSTANT.KEYS.COUNTER, textures.counter);
			this.textures.set(CONSTANT.KEYS.INFO, textures.info);
			this.textures.set(CONSTANT.KEYS.OTHER, textures.other);
			this.textures.set(CONSTANT.KEYS.BTN, textures.btn);
			listenner.emit('progress', 1);

			this.avatars = textures.avatar;
			this.servers = new Map(servers);
			this.lflist = new Map(lflist);
			this.lflist.set(CONSTANT.KEYS.NA, new LFList({ name : this.get.text(I18N_KEYS.LFLIST_NA), hash : 0x7dfcee6a, lflist : [], credit_limits : [], credits : [] }));
			this.model = new Map(room);
			this.cards = new Map(cards.map(i => [i[0], reactive(i[1])]));
			listenner.emit('progress', 1);

			await Promise.all([
				voice.init(sounds),
				hash ? recognizer.init(hash) : Promise.resolve()
			]);
			listenner.emit('progress', 1);

			this.unknown
				.update_pic(this.textures.get(CONSTANT.KEYS.OTHER)!.get(CONSTANT.KEYS.UNKNOWN) as string ?? '');
			this.back
				.update_pic(this.textures.get(CONSTANT.KEYS.OTHER)!.get(CONSTANT.KEYS.COVER) as string ?? '');
			listenner.emit('progress', 1);
		} catch (error) {
			await invoke.log.write(error);
			return false;
		}  finally {
			listenner.emit('end');
		}
		return true;
	};

	reload = async (overwrite : boolean = false) : Promise<boolean> => {
		try {
			await Promise.all([
				this.clear(),
				invoke.game.reload(overwrite)
			]);
			await this.init();
			return true;
		} catch (error) {
			await invoke.log.write(error);
		}
		return false;
	};

	replace = (value : string, replace : Array<string | number> | string | number) : string => {
		replace = typeof replace === 'object' ? replace : [replace];
		for (const str of replace) {
			value = value.replace(typeof str === 'string' ? '%ls' : '%d', `${str}`);
		}
		return value;
	};

	get = {
		textures : (type : string, key : string | number) : [string, string] | string => this.textures.get(type)?.get(key) ?? '',
		lflist : (key : string | number) : LFList => (typeof key === 'string'
				? this.lflist.get(key)
				: Array.from(this.lflist).find(i => i[1].hash === key)?.[1]
			)
			?? new LFList({ name : this.get.text(I18N_KEYS.LFLIST_NA), hash : 0x7dfcee6a, lflist : [], credit_limits : [], credits : [] }),
		text : (key : number, replace : string | number | Array<string> | Array<number> | Array<string | number> = []) : string => {
			switch (this.get.system(CONSTANT.KEYS.I18N)) {
				case CONSTANT.LANGUAGE.Zh_CN:
					return new YGOPRO_STR(Zh_CN[key]).toString(replace);
				case CONSTANT.LANGUAGE.Zh_TW:
					return new YGOPRO_STR(Zh_TW[key]).toString(replace);
				case CONSTANT.LANGUAGE.En_US:
					return new YGOPRO_STR(En_US[key]).toString(replace);
				case CONSTANT.LANGUAGE.Ja_JP:
					return new YGOPRO_STR(Ja_JP[key]).toString(replace);
				case CONSTANT.LANGUAGE.Ko_KR:
					return new YGOPRO_STR(Ko_KR[key]).toString(replace);
			}
			return new YGOPRO_STR(Zh_CN[key]).toString();
		},
		system : (key : string) : Array<string> | string | number | boolean | undefined => {
			for (const i of this.system)
				if (i[1].has(key))
					return i[1].get(key);
			return undefined;
		},
		system_index : (key : string) : number => {
			for (const [v, i] of Array.from(this.system).entries())
				if (i[1].has(key))
					return v;
			return - 1;
		},
		card : (key : string | number) : Card => {
			key = typeof key == 'string' ? parseInt(key) : key;
			return this.cards.get(key) ?? this.unknown;
		},
		cards : (filter ?: (i : Card) => boolean) : Array<Card> => {
			const cards = Array.from(this.cards.values());
			return filter ? cards
				.filter(filter) : cards;
		},
		codes : (filter ?: (i : Card) => boolean) => this.get.cards(filter).map(i => i.id),
		strings : {
			system : (key : number, replace : Array<string | number> | string | number = []) : string => {
				const value = this.strings.get(CONSTANT.KEYS.SYSTEM)!.get(key) ?? this.get.text(I18N_KEYS.UNKNOW);
				return this.replace(value, replace) + ' ';
			},
			victory : (key : number, replace : Array<string | number> | string | number = []) : string => {
				let value = this.strings.get(CONSTANT.KEYS.VICTORY)!.get(key) ?? this.get.text(I18N_KEYS.UNKNOW);
				replace = typeof replace === 'object' ? replace : [replace];
				for (const str of replace)
					value = value.replace(typeof str === 'string' ? '%ls' : '%d', `${str}`);
				return value;
			},
			race : (data : number) : string => {
				return Array.from(this.strings.get(CONSTANT.KEYS.RACE)!)
					.filter(i => Math.abs(i[0] & data) === i[0])
					.map(i => i[1])
					.join('|');
			},
			attribute : (data : number) : string => {
				return Array.from(this.strings.get(CONSTANT.KEYS.ATTRIBUTE)!)
					.filter(i => Math.abs(i[0] & data) === i[0])
					.map(i => i[1])
					.join('|');
			},
			ot : (data : number) : string => {
				return this.strings.get(CONSTANT.KEYS.OT)!
					.get(data) ?? '';
			},
			type : (data : number) : string => {
				return Array.from(this.strings.get(CONSTANT.KEYS.TYPE)!)
					.filter(i => ![0x81, 0x82].includes(i[0]) && Math.abs(i[0] & data) === i[0])
					.map(i => i[1])
					.join('|');
			},
			category : (data : number) : string => {
				return Array.from(this.strings.get(CONSTANT.KEYS.CATEGORY)!)
					.filter(i => Math.abs(i[0] & data) === i[0])
					.map(i => i[1])
					.join('|');
			},
			link : (data : number) : string => {
				return Array.from(this.strings.get(CONSTANT.KEYS.LINK)!)
					.filter(i => Math.abs(i[0] & data) === i[0])
					.map(i => i[1])
					.join('|');
			},
			setcode : (i : number) : string => {
				return this.strings.get(CONSTANT.KEYS.SETCODE)?.get(i) ?? `0x${i.toString(16)}`;
			},
			counter : (i : number) : string => {
				return this.strings.get(CONSTANT.KEYS.COUNTER)?.get(i) ?? this.get.text(I18N_KEYS.UNKNOW);
			}
		},
		desc : (data : number, replace : Array<string | number> | string | number = []) : string => {
			if (data <= this.max_string_id)
				return this.get.strings.system(data, replace);
			const code = (data >> 4) & this.max_card_id;
			const offset = data & 0xf;
			const card =  mainGame.get.card(code);
			const hint = card.hint[offset];
			return card === this.unknown || !hint ? this.get.text(I18N_KEYS.UNKNOW)
				: this.replace(hint, replace);
		},
		location : (loc : number) : string => {
			const locs = new Map([
				[LOCATION.NONE, I18N_KEYS.DUEL_LOCATION_NONE],
				[LOCATION.HAND, I18N_KEYS.DUEL_LOCATION_HAND],
				[LOCATION.DECK, I18N_KEYS.DUEL_LOCATION_DECK],
				[LOCATION.EXTRA, I18N_KEYS.DUEL_LOCATION_EX_DECK],
				[LOCATION.GRAVE, I18N_KEYS.DUEL_LOCATION_GRAVE],
				[LOCATION.REMOVED, I18N_KEYS.DUEL_LOCATION_REMOVED],
				[LOCATION.OVERLAY, I18N_KEYS.DUEL_LOCATION_OVERLAY],
				[LOCATION.MZONE, I18N_KEYS.DUEL_LOCATION_MZONE],
				[LOCATION.SZONE, I18N_KEYS.DUEL_LOCATION_SZONE]
			]);
			const key = locs.get(loc & LOCATION.OVERLAY ? LOCATION.OVERLAY : loc);
			return this.get.text(key ?? I18N_KEYS.UNKNOW);
		},
		name : (id ?: number) : string => {
			if (!id)
				return this.get.text(I18N_KEYS.UNKNOW);
			const card = mainGame.get.card(id);
			return card === this.unknown ? this.get.text(I18N_KEYS.UNKNOW) : card.name;
		},
		avatar : (tp : number) : string => this.avatars[this.get.system(tp > 1 ? CONSTANT.KEYS.SETTING_AVATAR_SERVER : !!tp ? CONSTANT.KEYS.SETTING_AVATAR_OPPO : CONSTANT.KEYS.SETTING_AVATAR_SELF) as number],
		counter : (counter : number) : string => {
			return this.get.textures(CONSTANT.KEYS.COUNTER, counter) as string | undefined
				?? this.get.textures(CONSTANT.KEYS.COUNTER, 0) as string;
		},
		spine : async (id : number | string) : Promise<Spine | undefined> => invoke.game.get_spine(Number(id))
	};

	clear = () : void => {
		this.cards.forEach(i => i.clear());
		for (const i of [CONSTANT.KEYS.BACKI, CONSTANT.KEYS.BACKII]) {
			const url = this.get.textures(CONSTANT.KEYS.OTHER, i) as string;
			if (url.startsWith('blob:http'))
				URL.revokeObjectURL(url);
		}
	};

	load = {
		pic : async (deck : Deck | Array<number | string | Card>) : Promise<void> => {
			if (deck instanceof Deck)
				deck = deck.main
					.concat(
						deck.side,
						deck.extra
					);
			const d : Array<number> = deck
				.map(i => {
					const c = i instanceof Card ? i : this.get.card(i);
					return c.has_pic() ? 0 : c.id;
				})
				.filter(i => i);
			(await invoke.game.get_pic(d))
				.forEach(i => this
					.get.card(i[0])
					.update_pic(i[1])
				);
			d
				.map(i => this.get.card(i))
				.filter(i => !i.has_pic())
				.forEach(i => i.update_pic(this.unknown.pic));
		}
	};

	unload = {
		ypk : async (name : string, del : boolean = false) : Promise<boolean> => {
			const i : [boolean, boolean] = await Promise.all([
				invoke.ypk.unload(name),
				del ? invoke.ypk.del(name) : Promise.resolve(true)
			]);
			return i[0] && i[1];
		}
	};

	chk = {
		result : {
			game : undefined as undefined | boolean
		},
		version : {
			game : async () : Promise<boolean> => {
				if (this.chk.result.game === undefined)
					this.chk.result.game = await invoke.game.chk_version();
				return this.chk.result.game;
			},
			superpre : async () : Promise<boolean> => {
				const controller : AbortController = new AbortController();
				const timer : ReturnType<typeof setTimeout> = setTimeout(() : void => controller.abort(), 15000);
				try {
					const time : Response = await fetch(CONSTANT.URL.SUPER_PRE_VERSION, {
						method : 'GET',
						signal : controller.signal
					});
					if (!time.ok) throw new Error(`HTTP ${time.status}`);
					const text : string = (await time.text()).trim();
					const timestamp : number = Number(text);
					if (!text || !Number.isFinite(timestamp) || timestamp <= 0)
						throw new Error();
					const date : Date = new Date(timestamp * 1000);
					if (!Number.isFinite(date.getTime())) throw new Error();
					if (await invoke.ypk.exists('ygopro-super-pre.ypk')) {
						const local : Date | undefined = await invoke.game.time(['expansions', 'ygopro-super-pre.ypk']);
						if (local) return local >= date;
					}
					return false;
				} finally {
					clearTimeout(timer);
				}
			},
		}
	};

	set = {
		system : async (k : string, v : string | number | boolean | Array<string>, write : boolean = true) => {
			let change = false;
			this.system.forEach(i => {
				const value = i.get(k);
				if (value !== undefined && (value !== v || Array.isArray(v))) {
					change = true;
					i.set(k, v);
				}
			});
			if (change)
				await invoke.game.set_system(k, this.get.system_index(k), v, write);
		}
	};

	exit = async () : Promise<void> => {
		if (!__WEB__) {
			const { exit } = await import('@tauri-apps/plugin-process');
			return await exit(1);
		}
	};

	sleep = async (time : number,
		func : Function = () => {},
		para : Array<any> = []
	) : Promise<void> => Promise.all([
		new Promise(resolve => setTimeout(resolve, time)),
		func(...para)
	]) as any;
};

const mainGame = new Game();
export default mainGame;
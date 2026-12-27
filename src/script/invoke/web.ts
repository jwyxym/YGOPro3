import * as toml from 'smol-toml';
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { YGOProCdb } from 'ygopro-cdb-encode';
import { YGOProLFList, type YGOProLFListItem, type YGOProLFListEntry } from 'ygopro-lflist-encode';

import Deck from '@/pages/deck/deck';
import { toast } from '@/pages/toast/toast';
import Card from '@/script/card';
import LFList from '@/script/lflist';
import db from '@/script/db';
import * as CONSTANT from '@/script/constant';
import http from '@/script/http';
import BaseInvoke from './base';
import { Spine } from './type';

const SQL = await initSqlJs({
	locateFile : () => wasmUrl
});

class Invoke extends BaseInvoke {
	game = {
		init : async () : Promise<boolean> => true,
		reload : async () : Promise<boolean> => true,
		time : async () : Promise<Date | undefined> => undefined,
		version : async () : Promise<string> => __VERSION__,
		chk_version : async () : Promise<boolean> => false,
		download : async () : Promise<string> => '',
		set_system : async (key : string, ct : number, value : string | number | boolean | Array<string>) : Promise<boolean> => {
			try {
				switch (ct) {
					case 0:
						await db.system.string.set(key, value as string);
						break;
					case 1:
						await db.system.bool.set(key, value as boolean);
						break;
					case 2:
						await db.system.number.set(key, value as number);
						break;
					case 3:
						await db.system.array.set(key, value as Array<string>);
						break;
				}
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		set_textures : async (key : string, _ : string, content ?: Uint8Array | Blob) : Promise<boolean> => {
			try {
				if (!content) {
					await db.textures.del(key);
					return true;
				}
				return Boolean(await db.textures.set(key, content as Blob));
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		get_srv : async (url : string) : Promise<string> => url,
		get_pic : async (deck : Array<number>) : Promise<Array<[number, string]>> => {
			try {
				return deck.map(i => [i,
					Math.floor(Math.log10(Math.abs(i))) < 8
						? CONSTANT.URL.PICS.join(i.toString())
						: CONSTANT.URL.SUPER_PRE_PICS.join(i.toString())
				]);
			} catch (error) {
				await this.log.write(error);
				return [];
			}
		},
		get_sound : async () : Promise<Array<[string, string]>> => {
			try {
				const i : string = await http.get<string>('./config/resource.toml', 'text');
				const data = toml.parse(i);
				const path = (value : string) : string => value
					? new URL(
						`${import.meta.env.BASE_URL}sound/${value}`,
						document.baseURI
					).href
					: '';
				return Object.entries(data.sound).map(i => [i[0], path(i[1] as string)]);
			} catch (error) {
				await this.log.write(error);
				return [];
			}
		},
		get_textures : async () : Promise<{
			ot : Map<number, string>,
			attribute : Map<number, string>,
			category : Map<number, string>,
			race : Map<number, string>,
			types : Map<number, string>,
			counter : Map<number, string>,
			link : Map<number, [string, string]>,
			info : Map<string, string>,
			other : Map<string, string>,
			btn : Map<string, [string, string]>,
			avatar : Array<string>,
		}> => {
			const urls : Array<string> = [];
			try {
				const [i, b] = await Promise.all([
					http.get<string>('./config/resource.toml', 'text'),
					db.textures.get_all()
				]);
				const data = toml.parse(i);
				const path = (value : string) : string => value
					? new URL(
						`${import.meta.env.BASE_URL}textures/${value}`,
						document.baseURI
					).href
					: '';
				const other = new Map(Object.entries(data.other).map(i => [i[0], path(i[1] as string)]));
				const back = new Map(b);
				const back_i = back.get(CONSTANT.KEYS.BACKI);
				const back_ii = back.get(CONSTANT.KEYS.BACKII);
				for (const [key, blob] of [[CONSTANT.KEYS.BACKI, back_i], [CONSTANT.KEYS.BACKII, back_ii]] as Array<[string, Blob | undefined]>) {
					if (!blob)
						continue;
					const url : string = URL.createObjectURL(blob);
					urls.push(url);
					other.set(key, url);
				}
				return {
					ot : new Map(Object.entries(data.ot).map(i => [Number(i[0]), path(i[1] as string)])),
					attribute : new Map(Object.entries(data.attribute).map(i => [Number(i[0]), path(i[1] as string)])),
					link : new Map(Object.entries(data.link).map(i => [
						Number(i[0]),
						(i[1] as [string, string]).map(path) as [string, string]
					])),
					category : new Map(Object.entries(data.category).map(i => [Number(i[0]), path(i[1] as string)])),
					race : new Map(Object.entries(data.race).map(i => [Number(i[0]), path(i[1] as string)])),
					types : new Map(Object.entries(data.types).map(i => [Number(i[0]), path(i[1] as string)])),
					counter : new Map(Object.entries(data.counter).map(i => [Number(i[0]), path(i[1] as string)])),
					info : new Map(Object.entries(data.info).map(i => [i[0], path(i[1] as string)])),
					btn : new Map(Object.entries(data.btn).map(i => [
						i[0],
						(i[1] as [string, string]).map(path) as [string, string]
					])),
					avatar : ((data.avatar as any).AVATAR as string[]).map(path),
					other
				};
			} catch (error) {
				urls.forEach((url : string) : void => URL.revokeObjectURL(url));
				await this.log.write(error);
				return {
					ot : new Map(),
					attribute : new Map(),
					link : new Map(),
					category : new Map(),
					race : new Map(),
					types : new Map(),
					counter : new Map(),
					info : new Map(),
					other : new Map(),
					btn : new Map(),
					avatar : []
				};
			}
		},
		get_cards : async () : Promise<Array<[number, Card]>> => {
			try {
				const version = await http.get<string>(CONSTANT.URL.SUPER_PRE_VERSION, 'text');
				const [db, pre_db] = await Promise.all([
					http.get<ArrayBuffer>(CONSTANT.URL.CDB, 'arrayBuffer'),
					http.get<ArrayBuffer>(`${CONSTANT.URL.PRE_CDB}?v=${version}`, 'arrayBuffer')
				]);
				const cdb = new YGOProCdb(SQL)
					.from(new Uint8Array(db));
				const pre_cdb = new YGOProCdb(SQL)
					.from(new Uint8Array(pre_db));
				const cards = cdb.find().concat(pre_cdb.find());
				return cards.map(c => [c.code, new Card({
					name : c.name,
					desc : c.desc,
					hint : c.strings,
					code : c.code,
					alias : c.alias,
					setcode : c.setcode,
					card_type : c.type,
					level : c.level,
					attribute : c.attribute,
					race : c.race,
					attack : c.attack,
					defense : c.defense,
					lscale : c.lscale,
					rscale : c.rscale,
					link : c.linkMarker,
					ot : c.ot,
					category : c.category
				})]);
			} catch (error) {
				await this.log.write(error);
				return [];
			}
		},
		get_system : async () : Promise<{
			string : Map<string, string>,
			bool : Map<string, boolean>,
			number : Map<string, number>,
			array : Map<string, Array<string>>,
		}> => {
			try {
				const i = await Promise.all([
					db.system.string.get_all(),
					db.system.bool.get_all(),
					db.system.number.get_all(),
					db.system.array.get_all(),
				]);
				const string = new Map(i[0]);
				const bool = new Map(i[1]);
				const number = new Map(i[2]);
				const array = new Map(i[3]);
				[
					CONSTANT.KEYS.SETTING_LOADING_EXPANSION,
					CONSTANT.KEYS.SETTING_EXTEND,
					CONSTANT.KEYS.SETTING_DGLAB_WAVEFORM,
				]
					.forEach(i => {
						if (!array.has(i))
							array.set(i, []);
					});
				[
					CONSTANT.KEYS.SETTING_CHK_HIDDEN_NAME,
					CONSTANT.KEYS.SETTING_CHK_HIDDEN_CHAT,
					CONSTANT.KEYS.SETTING_SINGLE_RPS,
					CONSTANT.KEYS.SETTING_SINGLE_NO_SHUFFLE,
					CONSTANT.KEYS.SETTING_SINGLE_NO_CHK,
					CONSTANT.KEYS.SETTING_CHK_PLUGIN_GET,
					CONSTANT.KEYS.SETTING_CHK_PLUGIN_POST,
					CONSTANT.KEYS.SETTING_CHK_PLUGIN_PUT,
					CONSTANT.KEYS.SETTING_CHK_PLUGIN_PATCH,
					CONSTANT.KEYS.SETTING_CHK_PLUGIN_DELETE,
					CONSTANT.KEYS.SETTING_CHK_PLUGIN_HEAD,
					CONSTANT.KEYS.SETTING_CHK_PLUGIN_OPTIONS
				]
					.forEach(i => {
						if (!bool.has(i))
							bool.set(i, false);
					});
				[
					CONSTANT.KEYS.SETTING_CHK_DELETE_YPK,
					CONSTANT.KEYS.SETTING_CHK_DELETE_REPLAY,
					CONSTANT.KEYS.SETTING_CHK_DELETE_DECK,
					CONSTANT.KEYS.SETTING_CHK_EXIT_DECK,
					CONSTANT.KEYS.SETTING_CHK_SWAP_BUTTON,
					CONSTANT.KEYS.SETTING_CHK_SORT_DECK,
					CONSTANT.KEYS.SETTING_CHK_DISRUPT_DECK,
					CONSTANT.KEYS.SETTING_CHK_CLEAR_DECK,
					CONSTANT.KEYS.SETTING_CHK_EXIT_SERVER,
					CONSTANT.KEYS.SETTING_CHK_SURRENDER,
					CONSTANT.KEYS.SETTING_CHK_DGLAB_SCRIPT,
					CONSTANT.KEYS.SETTING_CHK_CLICK_EFFECT
				]
					.forEach(i => {
						if (!bool.has(i))
							bool.set(i, true);
					});
				([
					[CONSTANT.KEYS.SETTING_SINGLE_START_LP, 8000],
					[CONSTANT.KEYS.SETTING_SINGLE_START_HAND, 5],
					[CONSTANT.KEYS.SETTING_SINGLE_DRAW, 1],
					[CONSTANT.KEYS.SETTING_VOICE_SOUND_EFFECT, 0.2],
					[CONSTANT.KEYS.SETTING_VOICE_BGM, 0.2],
					[CONSTANT.KEYS.SETTING_FRAME, 60],
					[CONSTANT.KEYS.SETTING_CT_CARD, 3],
					[CONSTANT.KEYS.SETTING_CT_DECK_MAIN, 60],
					[CONSTANT.KEYS.SETTING_CT_DECK_EX, 15],
					[CONSTANT.KEYS.SETTING_CT_DECK_SIDE, 15],
					[CONSTANT.KEYS.SETTING_CT_DOWNLOADCHUNKS_RETRIES, 8],
					[CONSTANT.KEYS.SETTING_DGLAB_MIN_TIME, 1],
					[CONSTANT.KEYS.SETTING_DGLAB_MAX_TIME, 4],
					[CONSTANT.KEYS.SETTING_DGLAB_RATIO_TIME, 2000],
					[CONSTANT.KEYS.SETTING_DGLAB_MIN_INTENSITY, 10],
					[CONSTANT.KEYS.SETTING_DGLAB_MAX_INTENSITY, 40],
					[CONSTANT.KEYS.SETTING_DGLAB_RATIO_INTENSITY, 200],
					[CONSTANT.KEYS.SETTING_CT_DECK_PRELINE, 10],
					[CONSTANT.KEYS.SETTING_CT_SIDE_PRELINE, 15],
					[CONSTANT.KEYS.SETTING_CT_ABOUT_PRELINE, 10],
					[CONSTANT.KEYS.SETTING_AVATAR_SELF, 0],
					[CONSTANT.KEYS.SETTING_AVATAR_OPPO, 0],
					[CONSTANT.KEYS.SETTING_AVATAR_SERVER, 0],
					[CONSTANT.KEYS.SETTING_AVATAR_WATCHER, 0],
				] as Array<[string, number]>)
					.forEach(i => {
						if (!number.has(i[0]))
							number.set(i[0], i[1]);
					});
				([
					[CONSTANT.KEYS.SETTING_SERVER_PLAYER_NAME, ''],
					[CONSTANT.KEYS.SETTING_SINGLE_LFLIST, ''],
					[CONSTANT.KEYS.SETTING_SERVER_ADDRESS, ''],
					[CONSTANT.KEYS.SETTING_SERVER_PASS, ''],
					[CONSTANT.KEYS.SETTING_DGLAB_SERVER, ''],
					[CONSTANT.KEYS.SETTING_SEARCH_SPLIT, '%%'],
					[CONSTANT.KEYS.I18N, 'zh-CN'],
				] as Array<[string, string]>)
					.forEach(i => {
						if (!string.has(i[0]))
							string.set(i[0], i[1]);
					});
				if (string.get(CONSTANT.KEYS.SETTING_SEARCH_SPLIT) === '')
					string.set(CONSTANT.KEYS.SETTING_SEARCH_SPLIT, '%%');
				if (!['zh-CN', 'ko-KR', 'ja-JP', 'en-US', 'zh-TW'].includes(string.get(CONSTANT.KEYS.I18N)!))
					string.set(CONSTANT.KEYS.I18N, 'zh-CN');

				const write = <T>(
					values : Map<string, T>,
					stored : Array<[string, T]>,
					set : (key : string, value : T) => Promise<IDBValidKey>
				) : Array<Promise<IDBValidKey>> => {
					const previous = new Map(stored);
					return Array.from(values)
						.filter(([key, value]) => !previous.has(key) || previous.get(key) !== value)
						.map(([key, value]) => set(key, value));
				};
				await Promise.all([
					...write(string, i[0], db.system.string.set),
					...write(bool, i[1], db.system.bool.set),
					...write(number, i[2], db.system.number.set),
					...write(array, i[3], db.system.array.set),
				]);

				return {
					string,
					bool,
					number,
					array
				};
			} catch (error) {
				await this.log.write(error);
				return {
					string : new Map(),
					bool : new Map(),
					number : new Map(),
					array : new Map()
				};
			}
		},
		get_server : async () : Promise<Array<[string, string]>> => {
			try {
				return [
					['wss://ygopro3.cn/ws', 'YGOPro3服']
				];
			} catch (error) {
				await this.log.write(error);
				return [];
			}
		},
		get_lflist : async () : Promise<Array<[string, LFList]>> => {
			try {
				const text : string = await http.get<string>(CONSTANT.URL.LFLIST, 'text');
				const list : YGOProLFList = new YGOProLFList().fromText(text);
				return list.items.map((item : YGOProLFListItem) : [string, LFList] => {
					const limits : Array<[string, number]> = [];
					const credits : Map<number, Array<[string, number]>> = new Map();
					for (const rule of item.creditLimits) {
						limits.push([rule.identifier, rule.limit]);
						for (const entry of rule.entries) {
							const values : Array<[string, number]> = credits.get(entry.code) ?? [];
							values.push([rule.identifier, entry.credit]);
							credits.set(entry.code, values);
						}
					}
					return [item.name, new LFList({
						name : item.name,
						hash : item.getHash(),
						lflist : item.entries.map((entry : YGOProLFListEntry) : [number, number] => [entry.code, entry.limit]),
						credit_limits : limits,
						credits : Array.from(credits)
					})];
				});
			} catch (error) {
				await this.log.write(error);
				return [];
			}
		},
		get_strings : async () : Promise<{
			system : Map<number, string>,
			victory : Map<number, string>,
			counter : Map<number, string>,
			setname : Map<number, string>
		}> => {
			try {
				const text = await http.get<string>(CONSTANT.URL.STRINGS, 'text');
				const data = {
					system : new Map<number, string>(),
					victory : new Map<number, string>(),
					counter : new Map<number, string>(),
					setname : new Map<number, string>()
				};

				for (const line of text.split(CONSTANT.REG.LINE_FEED)) {
					const match = line.trim().match(CONSTANT.REG.STRINGS);
					if (!match)
						continue;

					const type = match[1] as keyof typeof data;
					const key = Number(match[2]);
					if (!Number.isInteger(key) || key < 0 || key > 0xffffffff)
						continue;

					const value = type === 'setname'
						? match[3].split('\t')[0].trim()
						: match[3];

					data[type].set(key, value);
				}
				return data;
			} catch (error) {
				await this.log.write(error);
				return {
					system : new Map(),
					victory : new Map(),
					counter : new Map(),
					setname : new Map()
				};
			}
		},
		get_info : async (i18n : string = 'zh-CN') : Promise<{
			ot : Array<[number, string]>,
			attribute : Array<[number, string]>,
			link : Array<[number, string]>,
			category : Array<[number, string]>,
			race : Array<[number, string]>,
			types : Array<[number, string]>
		}> => {
			try {
				const text = await http.get<string>(`./config/cardinfo-${i18n}.toml`, 'text');
				const data = toml.parse(text);
				return {
					ot : Object.entries(data.ot).map(i => [Number(i[0]), i[1] as string]),
					attribute : Object.entries(data.attribute).map(i => [Number(i[0]), i[1] as string]),
					link : Object.entries(data.link).map(i => [Number(i[0]), i[1] as string]),
					category : Object.entries(data.category).map(i => [Number(i[0]), i[1] as string]),
					race : Object.entries(data.race).map(i => [Number(i[0]), i[1] as string]),
					types : Object.entries(data.types).map(i => [Number(i[0]), i[1] as string])
				};
			} catch (error) {
				await this.log.write(error);
				return {
					ot : [],
					attribute : [],
					link : [],
					category : [],
					race : [],
					types : []
				};
			}
		},
		get_room : async () : Promise<Array<[string, string]>> => {
			try {
				const i : string = await http.get<string>('./config/room_model.toml', 'text');
				return Object.entries(toml.parse(i)) as any;
			} catch (error) {
				await this.log.write(error);
				return [];
			}
		},
		get_script : async (id : number) : Promise<string> => {
			try {
				return await http.get<string>(`${CONSTANT.URL.LUA}c${id}.lua`, 'text');
			} catch (error) {
				await this.log.write(error);
				return '';
			}
		},
		get_hash : async () : Promise<ArrayBuffer | undefined> => {
			try {
				return __YOLO__
					? await http.get<ArrayBuffer>(CONSTANT.URL.HASH, 'arrayBuffer')
					: undefined;
			} catch (error) {
				await this.log.write(error);
				return undefined;
			}
		},
		get_spine : async (_id : number) : Promise<Spine | undefined> => {
			return undefined;
		}
	};
	deck = {
		get : async () : Promise<Array<Deck>> => {
			try {
				return await db.deck.get_all();
			} catch (error) {
				await this.log.write(error);
				return [];
			}
		},
		write : async (name : string, deck : string) : Promise<boolean> => {
			try {
				await db.deck.set(Deck.fromYdkString(deck).set_name(name));
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		rename : async (old_name : string, new_name : string) : Promise<boolean> => {
			try {
				const deck = await db.deck.get(old_name);
				deck.name = new_name;
				await db.deck.del(old_name);
				await db.deck.set(deck);
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		del : async (name : string) : Promise<boolean> => {
			try {
				await db.deck.del(name);
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		}
	};
	ypk = {
		del : async () => false,
		exists : async () => false,
		get : async () : Promise<Array<string>> => [],
		load : async (name ?: string) : Promise<boolean | Array<string>> => name ? false : [],
		unload : async () => true
	};
	server = {
		start : async () => 0,
		stop : async () => false
	};
	p2p = {
		host : async () : Promise<undefined> => undefined,
		join : async () : Promise<undefined> => undefined,
		stop : async () : Promise<void> => undefined
	};
	bot = {
		start : async () => undefined,
		stop : async () => false,
		list : async () => []
	};
	replay = {
		read : async (name : string) : Promise<Uint8Array> => {
			try {
				const replay = await db.replay.get(name);
				if (!replay)
					throw Error('cannot find replay');
				return replay;
			} catch (error) {
				await this.log.write(error);
				return new Uint8Array();
			}
		},
		save : async (name : string, content : Uint8Array) : Promise<string | void> => {
			try {
				if (!name.endsWith('.yrp3d') && !name.endsWith('.yrp'))
					name += '.yrp3d';
				if (await db.replay.has(name)) {
					const ext = name.split('.')[1] ?? 'yrp3d';
					name = new Date()
						.toLocaleString('sv-SE', { timeZoneName : 'short' })
						.slice(0, 19) + '.' + ext;
				}
				await db.replay.set(name, content);
				return name;
			} catch (error) {
				await this.log.write(error);
			}
		},
		list : async () : Promise<Array<string>> => {
			try {
				return (await db.replay.get_all()).map(i => i[0]);
			} catch (error) {
				await this.log.write(error);
				return [];
			}
		},
		rename : async (old_name : string, new_name : string) : Promise<boolean> => {
			try {
				const replay = await db.replay.get(old_name);
				if (!replay)
					throw Error('cannot find replay');
				await db.replay.del(old_name);
				await db.replay.set(new_name, replay);
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		del : async (name : string) : Promise<boolean> => {
			try {
				await db.replay.del(name);
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		}
	};
	js = {
		load : async () =>undefined,
		unload : async () => false,
		call : async () => undefined
	};
	plugin = {
		write : async () => false,
		read : async () => ''
	};
	log = {
		write : async (line : string) : Promise<boolean> => {
			toast.error(line);
			console.error(line);
			return true;
		}
	};
};

const invoke = new Invoke();
export default invoke;
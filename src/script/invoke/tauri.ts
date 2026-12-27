import { type InvokeArgs } from '@tauri-apps/api/core';
import * as bincode from 'bincode-ts';
import Deck from '@/pages/deck/deck';
import { toast } from '@/pages/toast/toast';
import Card from '@/script/card';
import LFList, { type LFListData } from '@/script/lflist';
import { KEYS } from '@/script/constant';
import BaseInvoke from './base';
import { Srv, Spine } from './type';

const _invoke = async <T>(command : string, args ?: InvokeArgs) : Promise<T> => {
	const api = await import('@tauri-apps/api/core');
	return api.invoke<T>(`plugin:ygopro3|${command}`, args);
};

class Invoke extends BaseInvoke {
	game = {
		init : async () : Promise<boolean> => {
			try {
				await _invoke<void>('init');
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		reload : async (overwrite : boolean) : Promise<boolean> => {
			try {
				await _invoke<void>('reload', { overwrite : overwrite });
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		time : async (path : Array<string>) : Promise<Date | undefined> => {
			try {
				const time = await _invoke<string>('get_time', { path : path });
				return time.length > 0 ? new Date(time) : undefined;
			} catch (error) {
				await this.log.write(error);
				return undefined;
			}
		},
		version : async () : Promise<string> => await _invoke<string>(
			'get_version'
		),
		chk_version : async () : Promise<boolean> => {
			try {
				return await _invoke<boolean>('chk_version');
			} catch (error) {
				await this.log.write(error);
				return true;
			}
		},
		download : async (url : string, name ?: string, chunk ?: number) : Promise<string> => {
			try {
				return await _invoke<string>('download', { url : url, name : name ?? '', chunk : chunk ?? 0});
			} catch (error) {
				await this.log.write(error);
				return '';
			}
		},
		set_system : async (key : string, ct : number, value : string | number | boolean | Array<string>, write : boolean) : Promise<boolean> => {
			try {
				await _invoke<void>('set_system', { key : key, ct : ct, value : JSON.stringify(value), write : write });
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		set_textures : async (key : string, value : string, content ?: Uint8Array | Blob) : Promise<boolean> => {
			try {
				const buffer = new ArrayBuffer(256);
				bincode.encode(
					bincode.Tuple(bincode.String, bincode.String),
					[key, value],
					buffer
				);
				const bytes = (() => {
					if (__ANDROID__) {
						content = content ? content as Uint8Array : new Uint8Array();
						const encoded = new Uint8Array(buffer);
						const bytes = new Uint8Array(encoded.length + content.length);
						bytes.set(encoded, 0);
						bytes.set(content, encoded.length);
						return bytes;
					} else
						return new Uint8Array(buffer);
				})();
				await _invoke<void>('set_textures', bytes);
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		get_srv : async (url : string) : Promise<string> => {
			try {
				const result = await _invoke<Srv>('get_srv', { url : url });
				return result.target + ':' + result.port;
			} catch (error) {
				await this.log.write(error);
				return url;
			}
		},
		get_pic : async (deck : Array<number>) : Promise<Array<[number, string]>> => {
			const urls : Array<string> = [];
			try {
				if (!deck.length) return [];
				const buffer = new ArrayBuffer(Math.max(1024, deck.length * 5 + 1));
				const size = bincode.encode(bincode.Collection(bincode.u32), deck, buffer);
				const encoded = new Uint8Array(buffer.slice(0, size));
				const result = await _invoke<ArrayBuffer>('get_pic', encoded);
				const pics : [Array<[number, string]>, Array<[number, Array<number>]>] = bincode.decode(bincode.Tuple(
					bincode.Collection(bincode.Tuple(bincode.u32, bincode.String)),
					bincode.Collection(bincode.Tuple(bincode.u32, bincode.Collection(bincode.u8)))
				), result).value as [Array<[number, string]>, Array<[number, Array<number>]>];
				const jpeg_header = [255, 216, 255, 224, 0, 16, 74, 70];
				const buffer_url : Array<[number, string]> = pics[1].map((i : [number, Array<number>]) : [number, string] => {
					const url : string = URL.createObjectURL(new Blob([new Uint8Array(i[1])], {
						type : i[1].slice(0, 8).every((v : number, index : number) : boolean => jpeg_header[index] === v) ? 'image/jpeg' : 'image/png'
					}));
					urls.push(url);
					return [i[0], url];
				});
				return [pics[0], buffer_url].flat();
			} catch (error) {
				urls.forEach((url : string) : void => URL.revokeObjectURL(url));
				await this.log.write(error);
				return [];
			}
		},
		get_sound : async () : Promise<Array<[string, string]>> => {
			try {
				const result = await _invoke<ArrayBuffer>('get_sound');
				return bincode.decode(
					bincode.Collection(bincode.Tuple(bincode.String, bincode.String)), result
				).value as Array<[string, string]>;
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
			try {
				const result = await _invoke<ArrayBuffer>('get_textures');
				const i = bincode.decode(bincode.Struct({
					ot : bincode.Collection(bincode.Tuple(bincode.u32, bincode.String)),
					attribute : bincode.Collection(bincode.Tuple(bincode.u32, bincode.String)),
					category : bincode.Collection(bincode.Tuple(bincode.u32, bincode.String)),
					race : bincode.Collection(bincode.Tuple(bincode.u32, bincode.String)),
					types : bincode.Collection(bincode.Tuple(bincode.u32, bincode.String)),
					counter : bincode.Collection(bincode.Tuple(bincode.u32, bincode.String)),
					link : bincode.Collection(bincode.Tuple(bincode.u32, bincode.Tuple(bincode.String, bincode.String))),
					info : bincode.Collection(bincode.Tuple(bincode.String, bincode.String)),
					other : bincode.Collection(bincode.Tuple(bincode.String, bincode.String)),
					btn : bincode.Collection(bincode.Tuple(bincode.String, bincode.Tuple(bincode.String, bincode.String))),
					avatar : bincode.Collection(bincode.String)
				}), result).value as {
					ot : Array<[number, string]>,
					attribute : Array<[number, string]>,
					category : Array<[number, string]>,
					race : Array<[number, string]>,
					types : Array<[number, string]>,
					counter : Array<[number, string]>,
					link : Array<[number, [string, string]]>,
					info : Array<[string, string]>,
					other : Array<[string, string]>,
					btn : Array<[string, [string, string]]>,
					avatar : Array<string>,
				};
				const other = new Map(i.other);
				const t = Date.now();
				for (const i of [KEYS.BACKI, KEYS.BACKII]) {
					const url = other.get(i);
					if (url)
						other.set(i, `${url}?t=${t}`);
				}
				return {
					ot : new Map(i.ot),
					attribute : new Map(i.attribute),
					link : new Map(i.link),
					category : new Map(i.category),
					race : new Map(i.race),
					types : new Map(i.types),
					counter : new Map(i.counter),
					info : new Map(i.info),
					btn : new Map(i.btn),
					avatar : i.avatar,
					other
				}
			} catch (error) {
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
				const result = await _invoke<ArrayBuffer>('get_cards');
				return (bincode.decode(bincode.Collection(
					bincode.Struct({
						name : bincode.String,
						desc : bincode.String,
						hint : bincode.Array(bincode.String, 16),
						code : bincode.u32,
						alias : bincode.u32,
						setcode : bincode.Array(bincode.u16, 16),
						card_type : bincode.u32,
						level : bincode.u32,
						attribute : bincode.u32,
						race : bincode.u32,
						attack : bincode.i32,
						defense : bincode.i32,
						lscale : bincode.u32,
						rscale : bincode.u32,
						link : bincode.u32,
						ot : bincode.u8,
						category : bincode.u32
					})), result).value as Array<{
						name : string;
						desc : string;
						hint : Array<string>;
						code : number;
						alias : number;
						setcode : Array<number>;
						card_type : number;
						level : number;
						attribute : number;
						race : number;
						attack : number;
						defense : number;
						lscale : number;
						rscale : number;
						link : number;
						ot : number;
						category : number;
					}>)
						.map(i => [i.code, new Card(i)]);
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
				const result = await _invoke<ArrayBuffer>('get_system');
				const i =  bincode.decode(
					bincode.Struct({
						string : bincode.Collection(bincode.Tuple(bincode.String, bincode.String)),
						bool : bincode.Collection(bincode.Tuple(bincode.String, bincode.bool)),
						number : bincode.Collection(bincode.Tuple(bincode.String, bincode.f64)),
						array : bincode.Collection(bincode.Tuple(bincode.String,  bincode.Collection(bincode.String))),
					}), result).value as {
						string : Array<[string, string]>,
						bool : Array<[string, boolean]>,
						number : Array<[string, number]>,
						array : Array<[string, Array<string>]>,
					};
				return {
					string : new Map(i.string),
					bool : new Map(i.bool),
					number : new Map(i.number),
					array : new Map(i.array)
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
				const result = await _invoke<ArrayBuffer>('get_server');
				return bincode.decode(bincode.Collection(
					bincode.Tuple(bincode.String, bincode.String)
				), result).value as Array<[string, string]>;
			} catch (error) {
				await this.log.write(error);
				return [];
			}
		},
		get_lflist : async () : Promise<Array<[string, LFList]>> => {
			try {
				const result : ArrayBuffer = await _invoke<ArrayBuffer>('get_lflist');
				const credits : bincode.Collection<bincode.Tuple<[typeof bincode.String, typeof bincode.u32]>> = bincode.Collection(bincode.Tuple(bincode.String, bincode.u32));
				const lists : LFListData[] = bincode.decode(bincode.Collection(
					bincode.Struct({
						name : bincode.String,
						hash : bincode.u32,
						lflist : bincode.Collection(bincode.Tuple(bincode.u32, bincode.u8)),
						credit_limits : credits,
						credits : bincode.Collection(bincode.Tuple(bincode.u32, credits))
					})
				), result).value as LFListData[];
				return lists.map((i : LFListData) : [string, LFList] => [i.name, new LFList(i)]);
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
				const result = await _invoke<ArrayBuffer>('get_strings');
				const i = bincode.decode(bincode.Struct({
					system : bincode.Collection(bincode.Tuple(bincode.u32, bincode.String)),
					victory : bincode.Collection(bincode.Tuple(bincode.u32, bincode.String)),
					counter : bincode.Collection(bincode.Tuple(bincode.u32, bincode.String)),
					setname : bincode.Collection(bincode.Tuple(bincode.u32, bincode.String))
				}), result).value as {
					system : Array<[number, string]>,
					victory : Array<[number, string]>,
					counter : Array<[number, string]>,
					setname : Array<[number, string]>,
				};
				return {
					system : new Map(i.system),
					victory : new Map(i.victory),
					counter : new Map(i.counter),
					setname : new Map(i.setname)
				};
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
		get_info : async (_ ?: string) : Promise<{
			ot : Array<[number, string]>,
			attribute : Array<[number, string]>,
			link : Array<[number, string]>,
			category : Array<[number, string]>,
			race : Array<[number, string]>,
			types : Array<[number, string]>
		}> => {
			try {
				const result = await _invoke<ArrayBuffer>('get_info');
				return bincode.decode(bincode.Struct({
					ot : bincode.Collection(bincode.Tuple(bincode.u32, bincode.String)),
					attribute : bincode.Collection(bincode.Tuple(bincode.u32, bincode.String)),
					link : bincode.Collection(bincode.Tuple(bincode.u32, bincode.String)),
					category : bincode.Collection(bincode.Tuple(bincode.u32, bincode.String)),
					race : bincode.Collection(bincode.Tuple(bincode.u32, bincode.String)),
					types : bincode.Collection(bincode.Tuple(bincode.u32, bincode.String))
				}), result).value as any;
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
				const result = await _invoke<ArrayBuffer>('get_room');
				return bincode.decode(bincode.Collection(
					bincode.Tuple(bincode.String, bincode.String)
				), result).value as Array<[string, string]>;
			} catch (error) {
				await this.log.write(error);
				return [];
			}
		},
		get_script : async (id : number) : Promise<string> => {
			try {
				return await _invoke<string>('get_script', { id });
			} catch (error) {
				await this.log.write(error);
				return '';
			}
		},
		get_hash : async () : Promise<ArrayBuffer | undefined> => {
			try {
				return await _invoke<ArrayBuffer>('get_hash');
			} catch (error) {
				await this.log.write(error);
				return undefined;
			}
		},
		get_spine : async (id : number) : Promise<Spine | undefined> => {
			try {
				return await _invoke<Spine>('get_spine', { id });
			} catch {
				return undefined;
			}
		}
	};
	deck = {
		get : async () : Promise<Array<Deck>> => {
			try {
				const result = await _invoke<ArrayBuffer>('get_deck');
				return (bincode.decode(bincode.Collection(
					bincode.Tuple(bincode.String, bincode.String)
				), result).value as Array<[string, string]>)
					.map(i => Deck.fromYdkString(i[1]).set_name(i[0]));
			} catch (error) {
				await this.log.write(error);
				return [];
			}
		},
		write : async (name : string, deck : string) : Promise<boolean> => {
			try {
				await _invoke<void>('write_deck', {
					name : `${name}${name.endsWith('.ydk') ? '' : '.ydk'}`,
					deck : deck
				});
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		rename : async (old_name : string, new_name : string) : Promise<boolean> => {
			try {
				await _invoke<void>('rename_deck', {
					oldName : old_name,
					newName : new_name
				});
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		del : async (name : string) : Promise<boolean> => {
			try {
				await _invoke<void>('del_deck', {
					name : `${name}${name.endsWith('.ydk') ? '' : '.ydk'}`
				});
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		}
	};
	ypk = {
		del : async (name : string) : Promise<boolean> => {
			try {
				await _invoke<void>('del_ypk', { name : name });
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		exists : async (name : string) : Promise<boolean> => {
			try {
				return await _invoke<boolean>('exists_ypk', { name : name });
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		
		get : async () : Promise<Array<string>> => {
			try {
				const result = await _invoke<ArrayBuffer>('get_ypk');
				return bincode.decode(
					bincode.Collection(bincode.String), result
				).value as Array<string>;
			} catch (error) {
				await this.log.write(error);
				return [];
			}
		},
		load : async (name ?: string) : Promise<boolean | Array<string>> => {
			try {
				if (name) {
					await _invoke<void>('load_ypk', { name : name });
					return true;
				} else return await this.ypk.get();
			} catch (error) {
				await this.log.write(error);
				return name ? false : [];
			}
		},
		unload : async (name : string) : Promise<boolean> => {
			try {
				await _invoke<void>('unload_ypk', { name : name });
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		}
	};
	server = {
		start : async (i : {
			lflist : number;
			rule : number;
			mode : number;
			replayMode : number;
			duelRule : number;
			noCheckDeck : number;
			noShuffleDeck : number;
			startLp : number;
			startHand : number;
			drawCount : number;
			timeLimit : number;
		}) : Promise<number> => {
			try {
				return await _invoke<number>('ygoserver_start', i);
			} catch (error) {
				await this.log.write(error);
				return 0;
			}
		},
		stop : async () : Promise<boolean> => {
			try {
				await _invoke<void>('ygoserver_stop');
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		}
	};
	p2p = {
		host : async (port : number) : Promise<string | undefined> => {
			try {
				return await _invoke<string>('p2p_host', { port });
			} catch (error : unknown) {
				await this.log.write(String(error));
				return undefined;
			}
		},
		join : async (code : string) : Promise<string | undefined> => {
			try {
				return await _invoke<string>('p2p_join', { code });
			} catch (error : unknown) {
				await this.log.write(String(error));
				return undefined;
			}
		},
		stop : async () : Promise<void> => {
			try {
				await _invoke<void>('p2p_stop');
			} catch (error : unknown) {
				await this.log.write(String(error));
			}
		}
	};
	bot = {
		start : async (args : string, deck : string) : Promise<void> => {
			try {
				await _invoke<void>('windbot_start', { args : args, deck : deck});
			} catch (error) {
				await this.log.write(error);
			}
		},
		stop : async () : Promise<boolean> => {
			try {
				await _invoke<void>('windbot_stop');
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		list : async () : Promise<Array<[string, string, string]>> => {
			try {
				const result = await _invoke<ArrayBuffer>('windbot_list');
				return bincode.decode(
					bincode.Collection(bincode.Tuple(bincode.String, bincode.String, bincode.String)), result
				).value as any;
			} catch (error) {
				await this.log.write(error);
				return [];
			}
		}
	};
	replay = {
		read : async (name : string) : Promise<Uint8Array> => {
			try {
				return new Uint8Array(await _invoke<ArrayBuffer>('replay_read', { name }));
			} catch (error) {
				await this.log.write(error);
				return new Uint8Array();
			}
		},
		save : async (name : string, content : Uint8Array) : Promise<string | void> => {
			try {
				const buffer = new ArrayBuffer(256);
				bincode.encode(
					bincode.String,
					name,
					buffer
				);
				const encoded = new Uint8Array(buffer);
				const bytes = new Uint8Array(encoded.length + content.length);
				bytes.set(encoded, 0);
				bytes.set(content, encoded.length);
				return await _invoke<string>('replay_save', bytes);
			} catch (error) {
				await this.log.write(error);
			}
		},
		list : async () : Promise<Array<string>> => {
			try {
				const result = await _invoke<ArrayBuffer>('replay_list');
				return bincode.decode(
					bincode.Collection(bincode.String), result
				).value as any;
			} catch (error) {
				await this.log.write(error);
				return [];
			}
		},
		rename : async (from : string, to : string) : Promise<boolean> => {
			try {
				await _invoke<ArrayBuffer>('replay_rename', { from : from, to : to });
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		del : async (name : string) : Promise<boolean> => {
			try {
				await _invoke<ArrayBuffer>('replay_del', { name : name });
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		}
	};
	js = {
		load : async (name : string) : Promise<string | undefined> => {
			try {
				return await _invoke<string>('js_load', { name });
			} catch (error) {
				await this.log.write(error);
				return undefined;
			}
		},
		unload : async (name : string) : Promise<boolean> => {
			try {
				await _invoke<void>('js_unload', { name });
				return true;
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		call : async<T> (name : string, args : Array<any> = []) : Promise<T | undefined> => {
			try {
				return JSON.parse(
					await _invoke<string>('js_call', { name, args : JSON.stringify(args) })
				) as T;
			} catch (error) {
				await this.log.write(error);
				return undefined;
			}
		}
	};
	plugin = {
		write : async (name : string, content : string) : Promise<boolean> => {
			try {
				const buffer = new ArrayBuffer(20480);
				bincode.encode(
					bincode.Tuple(bincode.String, bincode.String),
					[name, content],
					buffer
				);
				await _invoke<void>('plugin_write', new Uint8Array(buffer));
				return true
			} catch (error) {
				await this.log.write(error);
				return false;
			}
		},
		read : async (name : string) : Promise<string> => {
			try {
				return _invoke<string>('plugin_read', { name });
			} catch (error) {
				await this.log.write(error);
				return '';
			}
		}
	};
	log = {
		write : async (line : string) : Promise<boolean> => {
			try {
				console.error(line);
				toast.error(line);
				await _invoke<void>('write_log', { line : line.toString() });
				return true;
			} catch (error) {
				toast.error(error.toString());
				return false;
			}
		}
	};
};

const invoke = new Invoke();
export default invoke;
import { toRaw } from 'vue';
import * as CSS from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import { gsap } from 'gsap';
import lodash from 'lodash';

import Card, { TYPE } from '@/script/card';
import { KEYS, REG } from '@/script/constant';
import mainGame from '@/script/game';

import { COMMAND, LOCATION, POS, STATUS } from '@/pages/duel/ygo-protocol/network';
import connect from '@/pages/duel/connect';
import { Replay3D } from '@/pages/duel/ygo-protocol/yrp3d';

import * as SIZE from './scene-size';
import Axis from './axis';
import { duel } from './scene';

interface HTMLCardsElement extends HTMLDivElement {
	src : string
};

class Client_Card {
	three : CSS.CSS3DObject;
	location : number;
	owner : number;
	seq : number;
	pos : number;
	id : number;
	alias : number;
	card ?: Card;
	type : number;
	level : number;
	rank : number;
	link : number;
	attribute : number;
	race : number;
	atk : number;
	def : number;
	scale : number;
	overlay : number;
	overlays : Array<Client_Card>;
	status : number;
	is_public : boolean = false;
	hand_reveal_count = 0;
	equip ?: Client_Card;
	chain : number;
	activatable : Map<number, Array<{ desc ?: number; index : number; }>>;
	desc : Map<number, number>;
	hint_msg : string;
	info_dirty = false;
	need_change = {
		type : false,
		activate : false,
		counter : false,
		status : false,
		z : false,
		pos : false,
		loc : false,
		chain : false
	};
	counter : Map<number, number>;
	clicked : boolean;

	constructor () {
		this.owner = 0;
		this.location = 0;
		this.seq = 0;
		this.id = 0;
		this.alias = 0;
		this.card = undefined;
		this.alias = 0;
		this.type = 0;
		this.level = 0;
		this.rank = 0;
		this.link = 0;
		this.attribute = 0;
		this.race = 0;
		this.atk = 0;
		this.def = 0;
		this.scale = 0;
		this.overlay = 0;
		this.overlays = [];
		this.status = 0;
		this.chain = 0;
		this.pos = POS.FACEDOWN_ATTACK;
		this.three = this.init.on();
		this.activatable = new Map([
			[COMMAND.ACTIVATE, []],
			[COMMAND.SUMMON, []],
			[COMMAND.SPSUMMON, []],
			[COMMAND.SSET, []],
			[COMMAND.MSET, []],
			[COMMAND.REPOS, []],
			[COMMAND.ATTACK, []]
		]);
		this.desc = new Map();
		this.hint_msg = '';
		this.counter = new Map();
		this.clicked = false;
	};

	init = {
		on : () : CSS.CSS3DObject => {
			const dom = document.createElement('div');
			dom.classList.add('ygopro3__duel__card', 'font-atk');
			dom.appendChild(this.init.img(mainGame.back.pic));
			if (connect.replaying)
				dom.classList.add('show');
			else
				setTimeout(() => dom.classList.add('show'), 0);
			return new CSS.CSS3DObject(dom);
		},
		img : (src : string) : HTMLDivElement => {
			const div : HTMLCardsElement = document.createElement('div') as HTMLCardsElement;
			div.classList.add('ygopro3__duel__card__img');
			Object.defineProperty(div, 'src', {
				get : () : string => div.style.backgroundImage.match(REG.URL)?.[1] ?? mainGame.unknown.pic,
				set : (value : string) : void => {
					if (div.style.backgroundImage.match(REG.URL)?.[1] !== value)
						div.style.backgroundImage = `url("${value}")`;
				}
			});
			div.src = src;
			return div;
		},
		atk : () : HTMLDivElement => {
			const child = document.createElement('div');
			child.classList.add('ygopro3__duel__card__atk');
			child.innerText = '';
			return child;
		},
		info : () : HTMLDivElement => {
			const child : HTMLDivElement = document.createElement('div');
			child.classList.add('ygopro3__duel__card__info');
			return child;
		},
		counter : () : HTMLDivElement => {
			const child = document.createElement('div');
			child.classList.add('ygopro3__duel__card__counter');
			return child;
		}
	};

	detail = {
		elements : new Map() as Map<'atk' | 'info' | 'counter', HTMLDivElement>,
		get : (key : 'atk' | 'info' | 'counter') : HTMLDivElement => {
			const existing : HTMLDivElement | undefined = this.detail.elements.get(key);
			if (existing)
				return existing;
			const element : HTMLDivElement = this.init[key]();
			this.three.element.appendChild(element);
			this.detail.elements.set(key, element);
			return element;
		},
		show : (key : 'atk' | 'info' | 'counter', show : boolean) : void => {
			const element : HTMLDivElement | undefined = show
				? this.detail.get(key)
				: this.detail.elements.get(key);
			element?.classList.toggle('show', show);
		}
	}

	get = {
		hand_pos : () : number => {
			const own_hand : boolean = this.owner === 0 && connect.wait.self.position <= 3;
			const visible : boolean = !!this.id && (this.is_public || this.hand_reveal_count > 0
				|| own_hand || connect.protocol?.kind === 'replay');
			return visible ? POS.FACEUP_ATTACK : POS.FACEDOWN_ATTACK;
		},
		el : {
			img : () : HTMLCardsElement => this.three.element.children[0] as HTMLCardsElement,
			chain : () : HTMLDivElement => {
				const img : HTMLCardsElement = this.get.el.img();
				const existing : HTMLDivElement | null = img.querySelector('.ygopro3__duel__card__chain');
				if (existing)
					return existing;
				const chain : HTMLDivElement = document.createElement('div');
				chain.classList.add('ygopro3__duel__card__chain');
				chain.appendChild(document.createElement('span'));
				img.appendChild(chain);
				return chain;
			},
			border : (kind : 'hint' | 'select' = 'hint') : HTMLDivElement => {
				const img : HTMLCardsElement = this.get.el.img();
				const name : string = kind === 'select' ? 'ygopro3__duel__card__selection' : 'ygopro3__duel__card__border';
				const existing : HTMLDivElement | null = img.querySelector('.' + name);
				if (existing)
					return existing;
				const border : HTMLDivElement = document.createElement('div');
				border.classList.add(name);
				img.appendChild(border);
				return border;
			},
			atk : () : HTMLDivElement => this.detail.get('atk'),
			info : (query ?: string) : HTMLDivElement => {
				const container : HTMLDivElement = this.detail.get('info');
				if (!query)
					return container;
				const existing : HTMLDivElement | null = container.querySelector('.' + query);
				if (existing)
					return existing;
				const item : HTMLDivElement = document.createElement('div');
				const img : HTMLImageElement = document.createElement('img');
				item.classList.add(query);
				img.src = mainGame.get.textures(KEYS.INFO, query) as string;
				item.appendChild(img);
				item.appendChild(document.createElement('span'));
				container.appendChild(item);
				return item;
			},
			counter : () : HTMLDivElement => this.detail.get('counter')
		},
		activate : (key : string) : Array<{ desc ?: number; index : number; }> => {
			switch (key) {
				case KEYS.ACTIVATE:
					return this.activatable
						.get(COMMAND.ACTIVATE)
						?.filter(i => i.desc !== 1160) ?? [];
				case KEYS.SCALE:
					return this.activatable
						.get(COMMAND.ACTIVATE)
						?.filter(i => i.desc === 1160) ?? [];
				case KEYS.ATTACK:
					return this.activatable
						.get(COMMAND.ATTACK) ?? [];
				case KEYS.MSET:
					return this.activatable
						.get(COMMAND.MSET) ?? [];
				case KEYS.SSET:
					return this.activatable
						.get(COMMAND.SSET) ?? [];
				case KEYS.POS_ATTACK:
				case KEYS.POS_DEFENCE:
				case KEYS.FLIP:
					return this.activatable
						.get(COMMAND.REPOS) ?? [];
				case KEYS.SPSUMMON:
				case KEYS.PSUMMON:
					return this.activatable
						.get(COMMAND.SPSUMMON) ?? [];
				case KEYS.SUMMON:
					return this.activatable
						.get(COMMAND.SUMMON) ?? [];
				default: return [];
			}
		}
	};

	set = {
		selected : async () : Promise<void> => {
			if (connect.replaying)
				return;
			this.get.el.border('select').classList.toggle('show');
			await mainGame.sleep(200);
		},
		owner : (owner : number) : Client_Card => {
			this.need_change.z = this.need_change.z || this.owner !== owner;
			this.owner = owner;
			return this;
		},
		pos : (pos : number) : Client_Card => {
			if ((pos & POS.ATTACK) && (pos & POS.DEFENSE))
				pos &= ~ POS.DEFENSE;
			else if (!pos)
				pos = POS.FACEDOWN_ATTACK;
			this.need_change.pos = this.need_change.pos || this.pos !== pos;
			this.pos = pos;
			return this;
		},
		location : (location : number) : Client_Card => {
			if (this.location !== location)
				this.is_public = false;
			this.need_change.loc = this.need_change.loc || this.location !== location;
			this.need_change.type = this.need_change.type || this.location !== location;
			this.info_dirty ||= this.location !== location;
			this.location = location;
			return this;
		},
		seq : (seq : number) : Client_Card => {
			this.need_change.loc = this.need_change.loc || this.seq !== seq;
			this.need_change.type = this.need_change.type || this.seq !== seq;
			this.seq = seq;
			return this;
		},
		id : (id : number) : Client_Card => {
			if (!id)
				return this.clear.self();
			this.info_dirty ||= this.id !== id;
			this.id = id;
			return this;
		},
		alias : (alias : number) : Client_Card => {
			this.info_dirty ||= this.alias !== alias;
			this.alias = alias;
			return this;
		},
		atk : (atk : number) : Client_Card => {
			this.info_dirty ||= this.atk !== atk;
			this.atk = atk;
			return this;
		},
		def : (def : number) : Client_Card => {
			this.info_dirty ||= this.def !== def;
			this.def = def;
			return this;
		},
		type : (type : number) : Client_Card => {
			this.need_change.type = this.need_change.type || this.type !== type;
			this.info_dirty ||= this.type !== type;
			this.type = type;
			return this;
		},
		level : (level : number) : Client_Card => {
			this.need_change.type = this.need_change.type || this.level !== level;
			this.info_dirty ||= this.level !== level;
			this.level = level;
			return this;
		},
		rank : (rank : number) : Client_Card => {
			this.need_change.type = this.need_change.type || this.rank !== rank;
			this.info_dirty ||= this.rank !== rank;
			this.rank = rank;
			return this;
		},
		scale : (scale : number) : Client_Card => {
			this.need_change.type = this.need_change.type || this.scale !== scale;
			this.info_dirty ||= this.scale !== scale;
			this.scale = scale;
			return this;
		},
		link : (link : number) : Client_Card => {
			this.need_change.type = this.need_change.type || this.link !== link;
			this.info_dirty ||= this.link !== link;
			this.link = link;
			return this;
		},
		overlay : (overlay : number) : Client_Card => {
			this.need_change.type = this.need_change.type || this.overlay !== overlay;
			this.need_change.loc = this.need_change.loc || this.overlay !== overlay;
			this.overlay = overlay;
			return this;
		},
		attribute : (attribute : number) : Client_Card => {
			this.info_dirty ||= this.attribute !== attribute;
			this.attribute = attribute;
			return this;
		},
		race : (race : number) : Client_Card => {
			this.info_dirty ||= this.race !== race;
			this.race = race;
			return this;
		},
		counter : (ctype : number, ccount : number, add : boolean = true) : Client_Card => {
			this.need_change.counter = true;
			const ct : number = this.counter.get(ctype) ?? 0;
			const next = Math.max(0, add ? ct + ccount : ccount);
			this.info_dirty ||= ct !== next;
			this.counter.set(ctype, next);
			return this;
		},
		desc : (key : number, count : number) : Client_Card => {
			const next = Math.max(0, count);
			this.info_dirty ||= (this.desc.get(key) ?? 0) !== next;
			next > 0 ? this.desc.set(key, next) : this.desc.delete(key);
			return this;
		},
		hint_msg : (message : string) : Client_Card => {
			this.info_dirty ||= this.hint_msg !== message;
			this.hint_msg = message;
			return this;
		},
		activate : (flag : number, index : number, desc ?: number, chk : boolean = false) : Client_Card => {
			if (!(toRaw(connect.protocol!) instanceof Replay3D)) {
				this.need_change.activate ||= chk;
				this.activatable
					.get(flag)?.push({ index : index, desc : desc});
				if (chk && (this.location & (LOCATION.EXTRA | LOCATION.DECK | LOCATION.GRAVE | LOCATION.REMOVED)))
					duel.get.cards()
						.filter((card : Client_Card) : boolean => card.owner === this.owner && !!(card.location & this.location))
						.forEach((card : Client_Card) : void => { card.need_change.activate = true; });
			}
			return this;
		},
		status : (status : number) : Client_Card => {
			this.need_change.status = this.need_change.status || this.status !== status;
			this.status = status;
			return this;
		},
		public : (value : boolean) : Client_Card => {
			this.is_public = value;
			return this;
		},
		equip : (c : Client_Card) : Client_Card => {
			this.equip = c;
			return this;
		},
		chain : (ct : number) : Client_Card => {
			this.need_change.chain = this.need_change.chain || this.chain !== ct;
			this.chain = ct;
			return this;
		}
	};

	update = async (instant : boolean = false) : Promise<void> => {
		if (connect.replaying && !instant)
			return;
		const status = async () : Promise<void> => {
			this.need_change.status = false;
			const img : HTMLCardsElement = this.get.el.img();
			const invalid : boolean = !!(this.status & (STATUS.DISABLED | STATUS.FORBIDDEN))
				&& !!(this.location & LOCATION.ONFIELD)
				&& !(this.location & LOCATION.OVERLAY)
				&& !!(this.pos & POS.FACEUP);
			if (img.classList.contains('forbbiden') !== invalid) {
				img.classList.toggle('forbbiden', invalid);
				if (!instant) await mainGame.sleep(200);
			}
		}
		const activate = async () : Promise<void> => {
			if (!this.need_change.activate)
				return;
			this.need_change.activate = false;
			const img = this.get.el.img();
			const result = (() => {
				const cards = duel.get.cards()
					.filter(i => i.location & this.location && i.owner === this.owner);
				const seq = cards.length - 1;
				if ((this.location & (LOCATION.EXTRA | LOCATION.DECK | LOCATION.GRAVE | LOCATION.REMOVED))
					&& this.seq !== seq)
					return 0;
				const some = this.location & (LOCATION.HAND | LOCATION.ONFIELD) ?
					(i : number) : boolean => !!this.activatable.get(i)?.length
					: (i : number) : boolean => !!lodash.sumBy(cards.map(c => c.activatable.get(i)!), i => i.length)

				if ([COMMAND.ACTIVATE, COMMAND.SPSUMMON]
					.some(some))
					return 1;
				else if ([COMMAND.SSET, COMMAND.MSET, COMMAND.REPOS, COMMAND.ATTACK, COMMAND.SUMMON]
					.some(some))
					return 2;
				else return 0;
			})();
			switch (result) {
				case 0:
					img.classList.remove('activate', 'set');
					break;
				case 1:
					img.classList.remove('set');
					img.classList.add('activate');
					break;
				case 2:
					img.classList.remove('activate');
					img.classList.add('set');
					break;
			}
			if (!instant) await mainGame.sleep(100);
		};
		const counter = () : gsap.core.Timeline | void => {
			if (!this.need_change.counter) return;
			this.need_change.counter = false;
			const has_counter : boolean = Array.from(this.counter.values()).some((count : number) : boolean => count > 0);
			if (!has_counter && !this.detail.elements.has('counter'))
				return;
			const container : HTMLDivElement = this.get.el.counter();
			if (!has_counter) {
				gsap.killTweensOf(Array.from(container.querySelectorAll('*')));
				container.replaceChildren();
				return;
			}
			const tl = gsap.timeline();
			const create_counter = (counter : number) => {
				const div = document.createElement('div');
				//为指示物div设置class，class为指示物编号
				div.classList.add(`COUNTER${counter}`);
				//指示物图标
				const img = document.createElement('img');
				img.src = mainGame.get.counter(counter);

				//指示物数量
				const span = document.createElement('span');

				div.appendChild(img);
				div.appendChild(span);
				container.appendChild(div);
				return div;
			}
			let v = - 1;
			for (const [counter, ct] of this.counter) {
				const existing : HTMLElement | null = container.querySelector(`.COUNTER${counter}`);
				if (!ct && !existing)
					continue;
				const el : HTMLElement = existing ?? create_counter(counter);
				const text = ct.toString();
				const span = el.querySelector('span')!;
				if (ct) {
					v ++;
					if (gsap.getProperty(el, 'x') !== v * 28)
						tl.to(el, {
							x : v * 28,
							duration : 0.1
						}, 0);
					if (span.innerText !== text)
						if (gsap.getProperty(el, 'opacity'))
							if (gsap.getProperty(span, 'opacity')) {
								tl.to(span, {
									opacity : 0,
									duration : 0.1,
									onComplete : () => (span.innerText = text) as unknown as void
								}, 0.1);
								tl.to(span, {
									opacity : 1,
									duration : 0.1
								}, 0.2);
							} else {
								span.innerText = text;
								tl.to(span, {
									opacity : 1,
									duration : 0.1
								}, 0.1);
							}
						else {
							span.innerText = text;
							tl.to(el, {
								opacity : 1,
								duration : 0.1
							}, 0.1);
						}
				} else if (gsap.getProperty(el, 'opacity')) {
					tl.to(el, {
						x : 0,
						duration : 0.1
					}, 0);
					tl.to(el, {
						opacity : 0,
						duration : 0.1,
						onComplete : () => (span.innerText = text) as any as void
					}, 0);
				}
			}
			return tl;
		};
		const owner = () : gsap.core.Tween | void => {
			if (!this.need_change.z) return;
			this.need_change.z = false;
			return gsap.to(this.three.rotation, {
				z : this.owner * Math.PI,
				duration : 0.2
			});
		};
		const position = () : gsap.core.Timeline | void => {
			if (!this.need_change.pos) {
				if (this.pos & POS.FACEUP)
					this.get.el.img().src = mainGame.get.card(this.id).pic;
				return;
			}
			this.need_change.pos = false;
			const tl = gsap.timeline();
			const turn = (el : HTMLCardsElement, pic : string) => {
				tl.set(el, {
					rotationY : 0
				}, 0);
				tl.to(el, {
					rotationY : 90,
					duration : 0.1,
					onComplete : () => (el.src = pic ?? '') as unknown as void
				}, 0);
				tl.set(el, {
					rotationY : -90
				}, 0.2);
				tl.to(el, {
					rotationY : 0,
					duration : 0.1
				}, 0.25);
			};
			const img = this.get.el.img();
			const back = mainGame.back.pic;
			const is_back = img.src === back;
			const pic = mainGame.get.card(this.id).pic;
			if (this.id && img.src !== pic && (this.pos & POS.FACEUP) && !is_back)
				img.src = pic;
			else if ((this.pos & POS.FACEDOWN) && !is_back)
				turn(img, back);
			else if ((this.pos & POS.FACEUP) && is_back)
				turn(img, pic);
			const z = parseInt(gsap.getProperty(img, 'rotationZ').toString());
			if (this.location & LOCATION.MZONE) {
				if ((this.pos & POS.ATTACK) && z)
					tl.to(img, {
						rotationZ : 0,
						duration : 0.1,
					}, 0)
				else if ((this.pos & POS.DEFENSE) && !z)
					tl.to(img, {
						rotationZ : - 90,
						duration : 0.1,
					}, 0);
			} else if (z)
				tl.to(img, {
					rotationZ : 0,
					duration : 0.1,
				}, 0);
			return tl;
		};
		const location = () : gsap.core.Timeline | void => {
			if (!this.need_change.loc) return;
			this.need_change.loc = false;
			if (this.clicked)
				this.click.img();
			const axis = Axis.computed.card(this);
			const tl = gsap.timeline();
			if (this.three.position.x === axis.x
				&& this.three.position.y === axis.y
				&& this.three.position.z === axis.z
			) return;
			if (this.three.position.z < axis.z!) {
				tl.to(this.three.position, {
					z : axis.z,
					duration : 0.05
				}, 0);
				tl.to(this.three.position, {
					x : axis.x,
					y : axis.y,
					duration : 0.15
				}, 0.05);
			} else {
				tl.to(this.three.position, {
					x : axis.x,
					y : axis.y,
					duration : 0.15
				}, 0);
				tl.to(this.three.position, {
					z : axis.z,
					duration : 0.05
				}, 0.15);
			}
			return tl;
		};
		const atk = () : gsap.core.Timeline | void => {
			const atk : HTMLDivElement | undefined = this.detail.elements.get('atk');
			if (!atk?.classList.contains('show'))
				return;
			const obj = {
				atk : Math.max(this.atk, 0),
				def : Math.max(this.def, 0)
			};
			const text = this.type & TYPE.LINK ? obj.atk.toString() : `${obj.atk}/${obj.def}`;
			if (atk.innerText === text)
				return;
			if (atk.classList.contains('show')) {
				const tl = gsap.timeline();
				tl.to(atk, {
					opacity : 0,
					duration : 0.05,
					onComplete : () => atk.innerText = text as unknown as any
				}, 0);
				tl.to(atk, {
					opacity : 1,
					duration : 0.05
				}, 0.05);
				tl.set(atk, {
					clearProps : 'opacity'
				}, 0.1);
				return tl;
			} else
				atk.innerText = text;
			return;
		};
		const type = () : gsap.core.Timeline | void => {
			if (!this.need_change.type || !this.detail.elements.get('info')?.classList.contains('show')) return;
			this.need_change.type = false;
			const elements : Array<HTMLDivElement> = [];
			if (this.type & TYPE.LINK) {
				this.get.el.info(KEYS.LINK).querySelector('span')!.innerText = this.link.toString();
				elements.push(this.get.el.info(KEYS.LINK));
			} else if (this.type & TYPE.XYZ) {
				this.get.el.info(KEYS.RANK).querySelector('span')!.innerText = this.rank.toString();
				this.get.el.info(KEYS.OVERLAY).querySelector('span')!.innerText = this.overlay.toString();
				elements.push(this.get.el.info(KEYS.RANK));
				elements.push(this.get.el.info(KEYS.OVERLAY));
			} else if (this.type & TYPE.PENDULUM && this.location & LOCATION.SZONE && [0, 4].includes(this.seq)) {
				this.get.el.info(KEYS.SCALE).querySelector('span')!.innerText = this.scale.toString();
				elements.push(this.get.el.info(KEYS.SCALE));
			} else if (this.type & TYPE.TUNER) {
				this.get.el.info(KEYS.TUNER).querySelector('span')!.innerText = this.level.toString();
				elements.push(this.get.el.info(KEYS.TUNER));
			} else {
				this.get.el.info(KEYS.LEVEL).querySelector('span')!.innerText = this.level.toString();
				elements.push(this.get.el.info(KEYS.LEVEL));
			}
			const tl = gsap.timeline();
			Array.from(this.get.el.info().children).forEach((i) => {
				if (elements.includes(i as HTMLDivElement)) {
					if (gsap.getProperty(i, 'opacity'))
						tl.to(i, {
							opacity : 0,
							duration : 0.05
						}, 0);
					tl.set(i, {
						x : elements.indexOf(i as HTMLDivElement) * 30,
					}, 0.05);
					tl.to(i, {
						opacity : 1,
						duration : 0.05
					}, 0.05);
				} else {
					tl.to(i, {
						opacity : 0,
						duration : 0.05
					});
					tl.set(i, {
						x : 0,
					}, 0.05);
				}
			});
			return tl;
		};
		const chain = async () : Promise<void> => {
			if (!this.need_change.chain) return;
			this.need_change.chain = false;
			if (this.chain) {
				const chain : HTMLDivElement = this.get.el.chain();
				const span : HTMLSpanElement = chain.children[0] as HTMLSpanElement;
				span.textContent = this.chain.toString();
				chain.classList.add('show');
			} else {
				const chain : HTMLDivElement | null = this.get.el.img().querySelector('.ygopro3__duel__card__chain');
				if (chain) {
					chain.children[0].textContent = '';
					chain.classList.remove('show');
				}
			}
			if (!instant) await mainGame.sleep(100);
		};
		const onfield : boolean = !!(this.pos & POS.FACEUP
			&& (this.location & LOCATION.ONFIELD)
			&& !(this.location & LOCATION.OVERLAY)
		);
		const show_info : boolean = onfield && (this.location === LOCATION.MZONE
			|| !!((this.location & (LOCATION.SZONE | LOCATION.PZONE)) && (this.type & TYPE.PENDULUM)));
		const show_counter : boolean = onfield && Array.from(this.counter.values()).some((count : number) : boolean => count > 0);
		this.detail.show('atk', onfield && this.location === LOCATION.MZONE);
		this.detail.show('info', show_info);
		this.detail.show('counter', show_counter);
		const run = async () => {
			const tls = [
				owner(),
				location(),
				position(),
				atk(),
				type(),
				counter()
			]
				.filter(i => i !== undefined);
			if (tls.length) {
				const tl = gsap.timeline();
				tls.forEach(i => tl.add(i));
				if (instant) tl.progress(1);
				else await tl.then();
			}
		};
		if (this.clicked && !(this.location & LOCATION.HAND))
			this.click.img();
		if (this.location === LOCATION.HAND)
			this.set.pos(this.get.hand_pos());
		await Promise.all([
			run(),
			activate(),
			status(),
			chain()
		]);
	};

	clear = {
		self : () : Client_Card => {
			this.info_dirty ||= !!(this.id || this.alias || this.type || this.level || this.rank
				|| this.link || this.attribute || this.race || this.atk || this.def || this.scale);
			this.id = 0;
			this.is_public = false;
			this.card = undefined;
			this.alias = 0;
			this.type = 0;
			this.level = 0;
			this.rank = 0;
			this.link = 0;
			this.attribute = 0;
			this.race = 0;
			this.atk = 0;
			this.def = 0;
			this.scale = 0;
			this.set.status(0);
			this.need_change.type = true;
			if ((this.location & LOCATION.HAND) && this.owner)
				this.set.pos(POS.FACEDOWN_ATTACK);
			this.activatable = new Map([
				[COMMAND.ACTIVATE, []],
				[COMMAND.SUMMON, []],
				[COMMAND.SPSUMMON, []],
				[COMMAND.SSET, []],
				[COMMAND.MSET, []],
				[COMMAND.REPOS, []],
				[COMMAND.ATTACK, []]
			]);
			return this;
		},
		activate : () : Client_Card => {
			this.need_change.activate = true;
			if (this.location & (LOCATION.EXTRA | LOCATION.DECK | LOCATION.GRAVE | LOCATION.REMOVED))
				duel.get.cards()
					.filter((card : Client_Card) : boolean => card.owner === this.owner && !!(card.location & this.location))
					.forEach((card : Client_Card) : void => { card.need_change.activate = true; });
			this.activatable.set(COMMAND.ACTIVATE, [])
			this.activatable.set(COMMAND.SUMMON, []);
			this.activatable.set(COMMAND.SPSUMMON, []);
			this.activatable.set(COMMAND.SSET, []);
			this.activatable.set(COMMAND.MSET, []);
			this.activatable.set(COMMAND.REPOS, []);
			this.activatable.set(COMMAND.ATTACK, []);
			return this;
		},
		counter : () : Client_Card => {
			this.need_change.counter = true;
			this.info_dirty ||= Array.from(this.counter.values()).some(count => count > 0);
			this.counter.clear();
			return this;
		},
		equip : () : Client_Card => {
			this.equip = undefined;
			return this;
		}
	}

	hint = {
		activate : async () : Promise<void> => {
			if (connect.replaying)
				return;
			const img = this.get.el.img();
			if (img.classList.contains('activated'))
				return;
			img.classList.add('activated');
			await mainGame.sleep(600);
			img.classList.remove('activated');
		},
		negative : async () : Promise<void> => {
			if (connect.replaying)
				return;
			const img = this.get.el.img();
			if (img.classList.contains('disable'))
				return;
			img.classList.add('disable');
			await mainGame.sleep(600);
			img.classList.remove('disable');
		},
		selected : async () : Promise<void> => {
			if (connect.replaying)
				return;
			const tl = gsap.timeline();
			if ((this.location & LOCATION.OVERLAY)
				|| !(this.location & (LOCATION.ONFIELD | LOCATION.HAND))
			) {
				const div = this.get.el.img();
				tl.to(div, {
					x : `+= ${SIZE.WIDTH * 1.2}px`,
					duration : 0.1
				}, 0);
				tl.to(div, {
					x : `-= ${SIZE.WIDTH * 1.2}px`,
					duration : 0.1
				}, 0.6);
			} else {
				const div = this.get.el.border();
				tl.to(div, {
					opacity : 1,
					duration : 0.1
				}, 0);
				tl.to(div, {
					scale : 1.2,
					duration : 0.2
				}, 0.1);
				tl.to(div, {
					opacity : 0,
					duration : 0.2
				}, 0.3);
				tl.set(div, {
					scale : 1
				}, 0.5);
			}
			await tl.then();
		},
		equip : (show ?: boolean) : void => {
			if (this.location & LOCATION.ONFIELD) {
				const i = this.get.el.img();
				show ? i.classList.add('equip') : i.classList.remove('equip');
			}
		}
	};

	click = {
		img : () : void => {
			if (this.location & LOCATION.HAND) {
				const z : number = Axis.computed.hand_z(this.seq);
				const img : HTMLCardsElement = this.get.el.img();
				img.classList.contains('selected')
					? img.classList.remove('selected')
					: img.classList.add('selected');
				gsap.to(img, {
					y : this.clicked ? 0 : - SIZE.HEIGHT / 2,
					duration : 0.2,
					ease : 'power1.inOut',
					overwrite : 'auto'
				});
				this.three.position.z = z + (this.clicked ? 0 : SIZE.GAP.HAND * 2);
			}
			this.clicked = !this.clicked;
		}
	};

	contains = (target : HTMLElement) : boolean => this.three.element.contains(target);
};

export default Client_Card;
export type { HTMLCardsElement };
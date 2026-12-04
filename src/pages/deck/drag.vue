<template>
	<div
		ref = 'deck'
		class = 'drag no-scrollbar'
		:style = "{
			'--width' : `${width}px`,
			'--height' : `${height}px`
		}"
	>
		<div
			v-for = "(item, v) in [
				{ name : 'main', i18n : I18N_KEYS.DECK_MAIN },
				{ name : 'extra', i18n : I18N_KEYS.DECK_EXTRA },
				{ name : 'side', i18n : I18N_KEYS.DECK_SIDE }
			]"
			:style = "{ '--min_height' : `${(v ? 1 : 2) * page.height}px` }"
			class = 'group'
		>
			<span>{{ mainGame.get.text(item.i18n) }}&nbsp;:&nbsp;{{ page.count[v] }}
				<span v-if = 'props.lflist?.genesys && !v'>&nbsp;&nbsp;&nbsp;&nbsp;{{ page.genesys }}/{{ props.lflist?.genesys }}</span>
			</span>
			<div
				ref = 'group'
				:id = 'item.name'
				@dragstart = 'drag.start($event)'
				@dragenter = "drag.enter($event, item.name as 'main' | 'extra' | 'side')"
				@dragover.prevent = 'drag.scroll($event)'
				@dragleave = 'drag.leave($event)'
				@dragend.prevent = 'drag.end($event)'
			>
				<span/>
			</div>
		</div>
	</div>
</template>
<script setup lang = 'ts'>
	import { nextTick, onMounted, onUnmounted, reactive, useTemplateRef, watch, type TemplateRef } from 'vue';

	import mainGame from '@/script/game';
	import LFList from '@/script/lflist';
	import { I18N_KEYS } from '@/script/language/i18n';
	import Card, { TYPE } from '@/script/card';
	import { KEYS } from '@/script/constant';

	import { toast } from '@/pages/toast/toast';

	import Deck from './deck';
	import * as card from './card';

	const props = defineProps<{
		width : number;
		height : number;
		count : number;
		del : boolean;
		deck : Deck;
		lflist ?: LFList;
	}>();

	const group : TemplateRef<Array<HTMLDivElement>> = useTemplateRef<Array<HTMLDivElement>>('group');
	const deck = useTemplateRef('deck');
	let cards : [Array<HTMLDivElement>, Array<HTMLDivElement>, Array<HTMLDivElement>] = [[], [], []];

	const drag = {
		card : undefined as HTMLDivElement | undefined,
		list : undefined as HTMLDivElement | undefined,
		image : undefined as HTMLDivElement | undefined,
		on : undefined as undefined | number,
		err : false,
		set_image : function (e : DragEvent, card : HTMLDivElement) {
			if (!e.dataTransfer)
				return;
			const rect = card.getBoundingClientRect();
			const style = getComputedStyle(card);
			const width = rect.width || parseFloat(card.style.width) || parseFloat(style.width);
			const height = rect.height || parseFloat(card.style.height) || parseFloat(style.height);
			const image = card.cloneNode(true) as HTMLDivElement;
			image.classList.remove('move');
			image.style.position = 'fixed';
			image.style.left = '-10000px';
			image.style.top = '-10000px';
			image.style.width = width + 'px';
			image.style.height = height + 'px';
			image.style.pointerEvents = 'none';
			document.body.appendChild(image);
			e.dataTransfer.setDragImage(image, width / 2, height / 2);
			this.image = image;
		},
		start : function (e : DragEvent, copy ?: HTMLDivElement, list ?: HTMLDivElement, image ?: HTMLDivElement) {
			const target = e.target as HTMLElement;
			const card = copy ?? target.closest('.ygopro3__deck__card') as HTMLDivElement | null;
			if (!card)
				return;
			e.dataTransfer!.effectAllowed = 'move';
			if (!list && !e.currentTarget)
				return;
			this.set_image(e, image ?? card);
			window.addEventListener('dragover', this.scroll);
			this.card = card;
			this.list = list;
			if (this.list === undefined && group.value?.some(i => i === e.currentTarget))
				this.list = e.currentTarget as HTMLDivElement;
			this.list?.classList.add('move_ok');
			setTimeout(() => {
				card.classList.add('move');
			}, 0);
		},
		end : function (e : DragEvent) {
			e.dataTransfer!.effectAllowed = 'move';
			if (!this.card)
				return;
			window.removeEventListener('dragover', this.scroll);
			if (this.on) {
				clearInterval(this.on);
				this.on = undefined;
			}
			this.image?.remove();
			this.image = undefined;
			if (props.del && !group.value!.some(i => {
				const rect = i.getBoundingClientRect();
				return e.clientX >= rect.left
					&& e.clientX <= rect.right
					&& e.clientY >= rect.top
					&& e.clientY <= rect.bottom;
			}))
				this.card.remove();
			this.card.classList.remove('move');
			group.value!.forEach(i => {
				i.classList.remove('move_ok', 'move_err');
				(i.children[0] as HTMLSpanElement).innerText = '';
			});
			this.card = undefined;
			this.list = undefined;
			this.err = false;
			page.flush();
		},
		scroll : (e : DragEvent) : void => {
			if (!deck.value)
				return;
			const rect = deck.value.getBoundingClientRect();
			if (e.clientY > rect.bottom && !drag.on) {
				deck.value.scrollTop += window.innerHeight;
				drag.on = setInterval(() => {
					deck.value!.scrollTop += window.innerHeight;
				}, 400) as any as number;
			} else if (e.clientY < rect.top && !drag.on) {
				deck.value.scrollTop -= window.innerHeight;
				drag.on = setInterval(() => {
					deck.value!.scrollTop -= window.innerHeight;
				}, 400) as any as number;
			} else if (e.clientY >= rect.top && e.clientY <= rect.bottom && drag.on) {
				clearInterval(drag.on);
				drag.on = undefined;
			}
		},
		enter : function (e : DragEvent, name : 'main' | 'extra' | 'side') {
			e.dataTransfer!.effectAllowed = 'move';
			const target = e.target as HTMLElement;
			const list = e.currentTarget as HTMLDivElement | null;
			if (target === this.card
				|| !list
				|| !this.card)
				return;
			try {
				if (this.list !== list) {
					if (this.list) {
						this.list.classList.remove('move_ok', 'move_err');
						(this.list.children[0] as HTMLSpanElement).innerText = '';
					}
					const result = this.check(this.card, name);
					list.classList.add(result[0]);
					(list.children[0] as HTMLSpanElement).innerText = result[1];
					this.list = list;
					if (result[1])
						this.err = true;
					else {
						this.err = false;
						list.insertBefore(this.card, target === list ? null : target);
					}
				} else if (target === list && !this.err) {
					list.insertBefore(this.card, null);
				} else if (!this.err) {
					const cards = Array.from((list).children);
					const index = cards.indexOf(target);
					const this_index = cards.indexOf(this.card);
					list.insertBefore(this.card,
						index > this_index ? target.nextElementSibling : target
					);
				}
			} catch {}
		},
		leave : function (e : DragEvent) {
			const list = e.currentTarget as HTMLDivElement | null;
			if (!list)
				return;
			const rect = list.getBoundingClientRect();
			const in_list = e.clientX >= rect.left
				&& e.clientX <= rect.right
				&& e.clientY >= rect.top
				&& e.clientY <= rect.bottom;
			if (in_list)
				return;
			list.classList.remove('move_ok', 'move_err');
			(list.children[0] as HTMLSpanElement).innerText = '';
			if (this.list === list) {
				this.list = undefined;
				this.err = false;
			}
		},
		check : (el : HTMLDivElement | number | string, name : 'main' | 'extra' | 'side') : [string, string] => {
			const ok : [string, string] = ['move_ok', ''];
			const err = (i : string) : [string, string] => ['move_err', i];
			const get_code = (card : Card) => {
				while (card.alias) {
					const c = mainGame.get.card(card.alias);
					if (c === mainGame.unknown)
						break;
					card = c;
				}
				return card.id;
			};
			const is_element = el instanceof HTMLDivElement;
			const card : Card = mainGame.get.card(is_element ? el.dataset.id! : el);
			if (card.is_token())
				return err(mainGame.get.text(I18N_KEYS.DECK_RULE_CARD_TYPE));
			const code = get_code(card);
			let chk = 1;
			let count = 0;
			for (const group of cards) {
				for (const item of group) {
					if (is_element && item === el)
						chk = 0;
					if (get_code(mainGame.get.card(item.dataset.id!)) === code)
						count ++;
				}
			}
			const ct = props.lflist?.get.lflist(card.id) ?? mainGame.get.system(KEYS.SETTING_CT_CARD) as number;
			if (count + chk > ct)
				return err(mainGame.get.text(I18N_KEYS.DECK_RULE_CARD_MAX, ct.toString()));

			const genesys = chk * (props.lflist?.genesys ? props.lflist.get.glist(card.id) : 0);
			if (props.lflist && (page.genesys + genesys > props.lflist.genesys))
				return err(mainGame.get.text(I18N_KEYS.DECK_RULE_GENESYS_MAX, props.lflist.genesys));
			switch (name) {
				case 'main':
					if (cards[0].length + chk > (mainGame.get.system(KEYS.SETTING_CT_DECK_MAIN) as number))
						return err(mainGame.get.text(I18N_KEYS.DECK_RULE_DECK_MAX, mainGame.get.system(KEYS.SETTING_CT_DECK_MAIN) as number));
					else if (card.is_ex())
						return err(mainGame.get.text(I18N_KEYS.DECK_RULE_CARD_TYPE));
					return ok;
				case 'extra':
					if (cards[1].length + chk > (mainGame.get.system(KEYS.SETTING_CT_DECK_EX) as number))
						return err(mainGame.get.text(I18N_KEYS.DECK_RULE_DECK_MAX, mainGame.get.system(KEYS.SETTING_CT_DECK_EX) as number));
					else if (!card.is_ex())
						return err(mainGame.get.text(I18N_KEYS.DECK_RULE_CARD_TYPE));
					return ok;
				case 'side':
					if (cards[2].length + chk > (mainGame.get.system(KEYS.SETTING_CT_DECK_SIDE) as number))
						return err(mainGame.get.text(I18N_KEYS.DECK_RULE_DECK_MAX, mainGame.get.system(KEYS.SETTING_CT_DECK_SIDE) as number));
					return ok;
			}
		}
	};

	const page = reactive({
		height : 0,
		genesys : 0,
		count : [0, 0, 0],
		flush : function () : void {
			if (!group.value)
				return;
			cards = group.value.map((list : HTMLDivElement) : Array<HTMLDivElement> =>
				(Array.from(list.children) as Array<HTMLDivElement>)
					.filter((item : HTMLDivElement) : boolean => !!item.dataset.id)
			) as typeof cards;
			this.genesys = cards
				.flat()
				.map((item : HTMLDivElement) : number => props.lflist?.genesys ? props.lflist.get.glist(item.dataset.id!) : 0)
				.reduce((acc : number, cur : number) : number => acc + cur, 0);
			this.count = cards.map((list : Array<HTMLDivElement>) : number => list.length);
		},
		callback : (i : HTMLDivElement) : void => {
			if (!__ANDROID__)
				i.addEventListener('contextmenu', (e) => {
					e.preventDefault();
					card.remove(e.target);
					page.flush();
				});
			i.addEventListener('click', (e) => {
				e.preventDefault();
				emit('card', i.dataset.id!)
			});
		}
	});

	const touch = {
		id : undefined as number | undefined,
		timer : undefined as ReturnType<typeof setTimeout> | undefined,
		source : undefined as HTMLDivElement | undefined,
		image : undefined as HTMLDivElement | undefined,
		x : 0,
		y : 0,
		active : false,
		suppress : false,
		start : function (event : TouchEvent) : void {
			if (mainGame.get.system(KEYS.SETTING_CHK_DRAG_API)
				|| touch.id !== undefined
				|| event.touches.length !== 1
			)
				return;
			const target : HTMLElement | null = event.target instanceof HTMLElement
				? event.target : null;
			const source : HTMLDivElement | null = target?.closest('.ygopro3__deck__card') ?? null;
			const owner : HTMLElement | null = deck.value?.closest('main.deck') ?? null;
			if (!source || (!group.value?.some((list : HTMLDivElement) : boolean => list.contains(source))
				&& !(owner && owner.contains(source) && source.closest('.card_list'))))
				return;
			const point : Touch = event.changedTouches[0];
			touch.id = point.identifier;
			touch.source = source;
			touch.x = point.clientX;
			touch.y = point.clientY;
			touch.timer = setTimeout(() : void => {
				if (!touch.source || touch.id === undefined)
					return;
				const rect : DOMRect = touch.source.getBoundingClientRect();
				const image : HTMLDivElement = touch.source.cloneNode(true) as HTMLDivElement;
				image.style.cssText += `;position:fixed;z-index:10000;pointer-events:none;left:${touch.x}px;top:${touch.y}px;width:${rect.width}px;height:${rect.height}px;transform:translate(-50%,-50%);opacity:0.85`;
				document.body.appendChild(image);
				touch.image = image;
				touch.active = true;
				touch.suppress = true;
			}, 10);
		},
		move : function (event : TouchEvent) : void {
			const point : Touch | undefined = Array.from(event.changedTouches)
				.find((item : Touch) : boolean => item.identifier === touch.id);
			if (!point)
				return;
			if (!touch.active) {
				if (Math.hypot(point.clientX - touch.x, point.clientY - touch.y) > 8)
					touch.reset();
				return;
			}
			event.preventDefault();
			touch.x = point.clientX;
			touch.y = point.clientY;
			if (touch.image) {
				touch.image.style.left = `${touch.x}px`;
				touch.image.style.top = `${touch.y}px`;
			}
		},
		end : function (event : TouchEvent) : void {
			const point : Touch | undefined = Array.from(event.changedTouches)
				.find((item : Touch) : boolean => item.identifier === touch.id);
			if (!point)
				return;
			if (touch.active && touch.source && event.type !== 'touchcancel') {
				const list : HTMLDivElement | undefined = group.value?.find((item : HTMLDivElement) : boolean => {
					const rect : DOMRect = item.getBoundingClientRect();
					return point.clientX >= rect.left && point.clientX <= rect.right && point.clientY >= rect.top && point.clientY <= rect.bottom;
				});
				const original : boolean = !!group.value?.some((item : HTMLDivElement) : boolean => item.contains(touch.source!));
				if (list) {
					const card_element : HTMLDivElement = original ? touch.source : touch.source.cloneNode(true) as HTMLDivElement;
					if (!original) {
						const width : number = (props.width - 24) / props.count;
						card_element.style.width = `${width}px`;
						card_element.style.height = `${width * 1.45}px`;
						if (card_element.children[0] instanceof HTMLElement) {
							card_element.children[0].style.width = `${width * 0.4}px`;
							card_element.children[0].style.height = `${width * 0.4}px`;
							card_element.children[0].style.opacity = '0';
						}
						page.callback(card_element);
						card.count([card_element], props.lflist);
					}
					const result : [string, string] = drag.check(card_element, list.id as 'main' | 'extra' | 'side');
					if (result[1]) toast.error(result[1]);
					else {
						const element : Element | null = document.elementFromPoint(point.clientX, point.clientY);
						const target : HTMLDivElement | null = element?.closest('.ygopro3__deck__card') ?? null;
						if (target !== card_element)
							list.insertBefore(card_element, target && target.parentElement === list ? target : null);
						page.flush();
					}
				} else if (original && props.del) {
					touch.source.remove();
					page.flush();
				}
			}
			touch.reset();
		},
		click : function (event : MouseEvent) : void {
			if (!touch.suppress) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			touch.suppress = false;
		},
		reset : function () : void {
			clearTimeout(this.timer);
			this.image?.remove();
			this.image = undefined;
			this.source = undefined;
			this.id = undefined;
			this.active = false;
			if (this.suppress) setTimeout(() : void => { touch.suppress = false; }, 500);
		}
	};

	const mouse = {
		event : (event : MouseEvent, type : string) : TouchEvent => {
			const point : { identifier : number; clientX : number; clientY : number; } = {
				identifier : -1,
				clientX : event.clientX,
				clientY : event.clientY
			};
			return {
				type : type,
				target : event.target,
				touches : [point],
				changedTouches : [point],
				preventDefault : () : void => event.preventDefault()
			} as unknown as TouchEvent;
		},
		start : (event : MouseEvent) : void => {
			if (event.button === 0) touch.start(mouse.event(event, 'touchstart'));
		},
		move : (event : MouseEvent) : void => {
			if (touch.id === -1) touch.move(mouse.event(event, 'touchmove'));
		},
		end : (event : MouseEvent) : void => {
			if (event.button === 0 && touch.id === -1) touch.end(mouse.event(event, 'touchend'));
		},
		dragstart : (event : DragEvent) : void => {
			const target : HTMLElement | null = event.target instanceof HTMLElement ? event.target : null;
			const source : HTMLDivElement | null = target?.closest('.ygopro3__deck__card') ?? null;
			const owner : HTMLElement | null = deck.value?.closest('main.deck') ?? null;
			const in_deck : boolean = !!source && (!!group.value?.some((list : HTMLDivElement) : boolean => list.contains(source))
				|| !!(owner && owner.contains(source) && source.closest('.card_list')));
			if (touch.active || (in_deck && !mainGame.get.system(KEYS.SETTING_CHK_DRAG_API))) {
				event.preventDefault();
				event.stopImmediatePropagation();
			} else if (touch.id === -1) touch.reset();
		}
	};

	watch(() : LFList | undefined => props.lflist, (n : LFList | undefined) : void => {
		card.count(cards.flat(), n);
		page.flush();
	});

	onMounted(async () => {
		window.addEventListener('touchstart', touch.start, { passive : true });
		window.addEventListener('touchmove', touch.move, { passive : false });
		window.addEventListener('touchend', touch.end);
		window.addEventListener('touchcancel', touch.end);
		window.addEventListener('click', touch.click, true);
		window.addEventListener('mousedown', mouse.start);
		window.addEventListener('mousemove', mouse.move);
		window.addEventListener('mouseup', mouse.end);
		window.addEventListener('dragstart', mouse.dragstart, true);
		await mainGame.load.pic(props.deck);
		const width = (props.width - 4) / props.count;
		const height = width * 1.45;
		page.height = height * 2;
		cards = card.append(group.value!, props.deck, width, height, page.callback);
		card.count(cards.flat(), props.lflist);
		await nextTick();
		page.flush();
	});
	onUnmounted(() : void => {
		touch.reset();
		window.removeEventListener('touchstart', touch.start);
		window.removeEventListener('touchmove', touch.move);
		window.removeEventListener('touchend', touch.end);
		window.removeEventListener('touchcancel', touch.end);
		window.removeEventListener('click', touch.click, true);
		window.removeEventListener('mousedown', mouse.start);
		window.removeEventListener('mousemove', mouse.move);
		window.removeEventListener('mouseup', mouse.end);
		window.removeEventListener('dragstart', mouse.dragstart, true);
	});

	const emit = defineEmits<{
		card : [card : number | string];
	}>();

	defineExpose<{
		clear : () => void;
		sort : () => void;
		disrupt : () => void;
		to_deck : (name : string) => Deck;
		dragstart : (target : DragEvent) => void;
		dragend : (target : DragEvent) => void;
		add : (code : string | number) => void;
	}>({
		sort : () : void => {
			group.value!.forEach(list => {
				(Array.from(list.children) as Array<HTMLElement>)
					.filter(i => i.dataset.id)
					.sort((a : HTMLElement, b : HTMLElement) => {
						const card = {
							a : mainGame.get.card(a.dataset.id!),
							b : mainGame.get.card(b.dataset.id!)
						};
						const type = {
							main : TYPE.MONSTER | TYPE.SPELL | TYPE.TRAP,
							ex : TYPE.LINK | TYPE.XYZ | TYPE.FUSION | TYPE.SYNCHRO
						};
						const type_a = card.a.type & type.main;
						const type_b = card.b.type & type.main;
						const type_a_ex = card.a.type & type.ex;
						const type_b_ex = card.b.type & type.ex;
						return type_a === type_b
							? type_a_ex === type_b_ex
								? card.a.level === card.b.level
									? card.a.id - card.b.id
									: card.b.level - card.a.level
								: type_a_ex - type_b_ex
							: type_a - type_b;
					})
					.forEach(i => list.appendChild(i));
			});
			page.flush();
		},
		clear : () : void => {
			group.value!.forEach(list => {
				(Array.from(list.children) as Array<HTMLElement>)
					.filter(i => i.dataset.id)
					.forEach(i => i.remove());
			});
			page.flush();
		},
		disrupt : () : void => {
			group.value!.forEach(list => {
				const deck = (Array.from(list.children) as Array<HTMLElement>)
					.filter(i => i.dataset.id);
				for (let i = deck.length - 1; i > 0; i --) {
					const v = Math.floor(Math.random() * (i + 1));
					[deck[i], deck[v]] = [deck[v], deck[i]];
				}
				deck.forEach(i => list.appendChild(i));
			});
			page.flush();
		},
		to_deck : (name : string) : Deck => new Deck({
			main : (Array.from(group.value![0].children) as Array<HTMLElement>)
				.filter(i => i.dataset.id)
				.map(i => Number(i.dataset.id)),
			extra : (Array.from(group.value![1].children) as Array<HTMLElement>)
				.filter(i => i.dataset.id)
				.map(i => Number(i.dataset.id)),
			side : (Array.from(group.value![2].children) as Array<HTMLElement>)
				.filter(i => i.dataset.id)
				.map(i => Number(i.dataset.id)),
			name : name
		}),
		dragstart : (e) => {
			const target = e.target as HTMLElement;
			const source = target.closest('.ygopro3__deck__card') as HTMLDivElement | null;
			if (!source)
				return;
			if (group.value?.some(i => i.contains(source))) {
				drag.start(e);
				return;
			}
			const width = (props.width - 24) / props.count;
			const height = width * 1.45;
			const copy = source.cloneNode(true) as HTMLDivElement;
			copy.style.width = width + 'px';
			copy.style.height = height + 'px';
			page.callback(copy);
			if (copy.children[0] instanceof HTMLElement) {
				copy.children[0].style.width = width * 0.4 + 'px';
				copy.children[0].style.height = width * 0.4 + 'px';
				copy.children[0].style.opacity = '0';
			}
			card.count([copy], props.lflist);
			drag.start(e, copy, undefined, source);
		},
		dragend : (e) => drag.end(e),
		add : (code : string | number) => {
			const c = mainGame.get.card(code);
			let deck : 0 | 1 | 2;
			if (c.is_ex())
				deck = cards[1].length < (mainGame.get.system(KEYS.SETTING_CT_DECK_EX) as number)
					? 1 : 2;
			else
				deck = cards[0].length < (mainGame.get.system(KEYS.SETTING_CT_DECK_MAIN) as number)
					? 0 : 2;

			const [_, err] = drag.check(code, ['main', 'extra', 'side'][deck] as 'main' | 'extra' | 'side');
			if (err)
				toast.error(err);
			else {
				const width = (props.width - 24) / props.count;
				const height = width * 1.45;
				const el = card.add(code, width, height, group.value![deck], page.callback);
				card.count([el], props.lflist);
				page.flush();
			}
		}
	});
</script>
<style scoped lang = 'scss'>
	.drag {
		width: var(--width);
		height: var(--height);
		overflow-y: auto;
		overflow-x: hidden;
		scroll-behavior: smooth;
		color: white;
		display: flex;
		flex-direction: column;
		> div {
			display: flex;
			flex-direction: column;
			> div {
				display: flex;
				flex-wrap: wrap;
				align-content: flex-start;
				min-height: var(--min_height);
				border: white 2px solid;
				span {
					position: absolute;
					left: 50%;
					top: 50%;
					transform: translate(-50%, -50%);
					z-index: 1;
					font-size: 32px;
					user-select: none;
				}
				&.move_ok {
					border-color: blue;
				}
				&.move_err {
					border-color: red;
					color: red;
					position: relative;
					&::after {
						position: absolute;
						top: 50%;
						left: 50%;
						transform: translate(-50%, -50%);
						width: 100%;
						height: 100%;
						background: rgba(255, 255, 255, 0.3);
					}
				}
				&::after {
					content: '';
					background: rgba(255, 255, 255, 0);
				}
			}
		}
	}
</style>
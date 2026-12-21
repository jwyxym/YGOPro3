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
				<template v-if = '!v'>
					<span
						v-for = '[key, color] in props.lflist?.creditColors'
						:key = 'key'
						class = 'credit-total'
						:style = '{ color }'
					>{{ key }} {{ page.totals.get(key) ?? 0 }}/{{ props.lflist?.credit_limits.get(key) }}</span>
				</template>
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
	import { nextTick, onMounted, reactive, useTemplateRef, watch, type TemplateRef } from 'vue';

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

			const list : LFList | undefined = props.lflist;
			if (chk && list) {
				const values : Map<string, number> | undefined = list.credits.get(code);
				if (values) {
					for (const [key, value] of values) {
						const limit : number | undefined = list.credit_limits.get(key);
						if (value > 0 && limit !== undefined && (page.totals.get(key) ?? 0) + value > limit)
							return err(`${key} ${mainGame.get.text(I18N_KEYS.DECK_RULE_GENESYS_MAX, limit)}`);
					}
				}
			}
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
		totals : new Map<string, number>(),
		count : [0, 0, 0],
		flush : function () : void {
			if (!group.value)
				return;
			cards = group.value.map((list : HTMLDivElement) : Array<HTMLDivElement> =>
				(Array.from(list.children) as Array<HTMLDivElement>)
					.filter((item : HTMLDivElement) : boolean => !!item.dataset.id)
			) as typeof cards;
			this.totals.clear();
			const list : LFList | undefined = props.lflist;
			if (list?.credit_limits.size) {
				for (const item of cards.flat()) {
					const values : Map<string, number> | undefined = list.credits.get(list.get.code(item.dataset.id!));
					if (!values)
						continue;
					for (const [key, value] of values)
						this.totals.set(key, (this.totals.get(key) ?? 0) + value);
				}
			}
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

	watch(() : LFList | undefined => props.lflist, (n : LFList | undefined) : void => {
		card.count(cards.flat(), n);
		page.flush();
	});

	onMounted(async () => {
		await mainGame.load.pic(props.deck);
		const width = (props.width - 4) / props.count;
		const height = width * 1.45;
		page.height = height * 2;
		cards = card.append(group.value!, props.deck, width, height, page.callback);
		card.count(cards.flat(), props.lflist);
		await nextTick();
		page.flush();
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
	.credit-total {
		display: inline-block;
		max-width: 100%;
		overflow-wrap: anywhere;
		margin: 2px 0 2px 8px;
		padding: 1px 6px;
		border-radius: 5px;
		background: #08090de6;
		font-variant-numeric: tabular-nums;
		font-size: 0.9em;
	}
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
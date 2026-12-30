<template>
	<div
		ref = 'info'
		class = 'no-scrollbar info able-copy ygopro3__card__info'
		:style = "{ '--width' : `${width}px`, '--height' : `${height}px`, '--color' : page.card.orgin ? 'orange' : 'white' }"
	>
		<div>
			<div>
				<div :style = "{ '--url' : `url('${page.card.pic}')` }"></div>
				<div v-show = 'page.card.id'>
					<Button
						:content = 'mainGame.get.text(I18N_KEYS.CLOSE)'
						@click = 'page.clear'
					/>
					<Button
						:content = 'mainGame.get.text(I18N_KEYS.DECK_RELATED_CARD)'
						@click = "emit('about', page.card.id)"
					/>
				</div>
			</div>
			<div v-show = 'page.card.id'>
				<transition name = 'opacity'>
					<span v-show = 'page.show' class = 'card_name'>{{ page.card.name }}</span>
				</transition>
				<transition name = 'opacity'>
					<span v-show = 'page.show'>{{ page.card.id }}</span>
				</transition>
			</div>
		</div>
		<transition name = 'opacity'>
			<div v-show = 'page.show_hint'>
				<span
					v-for = 'i in page.card.hint'
				>
					*&nbsp;{{ i }}
				</span>
			</div>
		</transition>
		<transition name = 'opacity'>
			<div v-show = 'page.show'>
				<div v-show = 'page.show'>
					<span>{{ mainGame.get.text(I18N_KEYS.CARD_INFO_TYPE) }}&nbsp;:&nbsp;</span>
					<span>{{ page.card.type }}</span>
				</div>
				<div></div>
				<div v-show = 'page.card.lv'>
					<span>{{ mainGame.get.text(I18N_KEYS.CARD_INFO_LV) }}&nbsp;:&nbsp;</span>
					<span>{{ page.card.lv }}</span>
				</div>
				<div v-if = 'page.card.scale'>
					<span>{{ mainGame.get.text(I18N_KEYS.CARD_INFO_SCALE) }}&nbsp;:&nbsp;</span>
					<span>{{ page.card.scale }}</span>
				</div>
				<div v-else></div>
				<div v-show = 'page.card.race'>
					<span>{{ mainGame.get.text(I18N_KEYS.CARD_INFO_RACE) }}&nbsp;:&nbsp;</span>
					<span>{{ page.card.race }}</span>
				</div>
				<div v-show = 'page.card.attribute'>
					<span>{{ mainGame.get.text(I18N_KEYS.CARD_INFO_ATTRIBUTE) }}&nbsp;:&nbsp;</span>
					<span>{{ page.card.attribute }}</span>
				</div>
				<div v-if = 'page.card.atk'>
					<span>{{ mainGame.get.text(I18N_KEYS.CARD_INFO_ATK) }}&nbsp;:&nbsp;</span>
					<span>{{ page.card.atk }}</span>
				</div>
				<div v-else></div>
				<div v-if = 'page.card.def'>
					<span>{{ mainGame.get.text(I18N_KEYS.CARD_INFO_DEF) }}&nbsp;:&nbsp;</span>
					<span>{{ page.card.def }}</span>
				</div>
				<div v-else></div>
			</div>
		</transition>
		<transition name = 'opacity'>
			<div v-show = 'page.card.setcode.length'>
				<span>{{ mainGame.get.text(I18N_KEYS.CARD_INFO_SETCODE) }}&nbsp;:&nbsp;</span>
				<div v-for = 'i in page.card.setcode'>
					<span>{{ i }}</span>
				</div>
			</div>
		</transition>
		<transition name = 'opacity'>
			<p v-show = 'page.show'>
				<span v-show = 'page.show'>{{ mainGame.get.text(I18N_KEYS.CARD_INFO_DESC) }}&nbsp;:</span>
				<br/>
				{{ page.card.description }}
			</p>
		</transition>
	</div>
</template>
<script setup lang = 'ts'>
	import { onMounted, onUnmounted, reactive, watch, nextTick, useTemplateRef } from 'vue';
	import Mark from 'mark.js';
	import mainGame from '@/script/game';
	import { I18N_KEYS } from '@/script/language/i18n';
	import Card, { TYPE } from '@/script/card';
	import Button from '@/ui/button.vue';
	import Client_Card from '@/pages/duel/scene/client_card';
	import { LOCATION } from '@/pages/duel/ygo-protocol/network';

	let mark : InstanceType<typeof Mark> | undefined;
	const info = useTemplateRef('info');

	const emit = defineEmits<{
		'update:modelValue' : [];
		'about': [id : number];
	}>();

	const page = reactive({
		show : false,
		show_hint : false,
		card : {
			orgin : '1',
			pic : mainGame.unknown.pic,
			name : '',
			id : 0,
			ot : '',
			lv : '',
			type : '',
			attribute : '',
			race : '',
			description : '',
			scale : '',
			atk : '',
			def : '',
			setcode : [] as Array<string>,
			hint : [] as Array<string>,
		},
		clear : () : void => {
			emit('update:modelValue');
			page.show = false;
			page.show_hint = false;
		}
	})

	const props = defineProps<{
		modelValue ?: string | number | Card | Client_Card;
		height : number;
		width : number;
		desc ?: Array<string>;
		revision ?: number;
	}>();

	watch(() => [props.modelValue, props.revision] as const, ([n]) => {
		page.card = {
			orgin : '',
			pic : mainGame.back.pic,
			name : '',
			id : 0,
			ot : '',
			lv : '',
			type : '',
			attribute : '',
			race : '',
			description : '',
			scale : '',
			atk : '',
			def : '',
			setcode : [],
			hint : []
		}
		page.show = false;
		page.show_hint = false;
		if (n instanceof Client_Card) {
			n.info_dirty = false;
			if (!n.id)
				return;
			const [card, orgin] = !n.alias || Math.abs(n.alias - n.id) <= 20 ? [mainGame.get.card(n.id), undefined]
				: [mainGame.get.card(n.alias), mainGame.get.card(n.id)];
			page.card.orgin = orgin?.name ?? '';
			page.card.id = card.id;
			page.card.pic = (orgin ?? card).pic;
			page.card.name = card.name;
			page.card.description = (orgin ?? card).desc;
			page.card.setcode = card.setcode
				.filter(i => i)
				.map(i  => mainGame.get.strings.setcode(i));
			page.card.type = mainGame.get.strings.type(n.type);
			if (n.location & LOCATION.ONFIELD && n.hint_msg)
				page.card.hint.push(n.hint_msg);
			n.desc.forEach((v, i) => {
				if (v > 0)
					page.card.hint.push(mainGame.get.desc(i));
			});
			n.counter.forEach((count : number, type : number) : void => {
				if (count > 0)
					page.card.hint.push(`${mainGame.get.strings.counter(type)} : ${count}`);
			});
			if (n.type & TYPE.MONSTER) {
				page.card.attribute = mainGame.get.strings.attribute(n.attribute);
				page.card.race = mainGame.get.strings.race(n.race);
				page.card.lv = (n.type & TYPE.XYZ ? n.rank : n.level).toString();
				page.card.atk = n.atk >= 0 ? n.atk.toString() : '?';
				if (!(n.type & TYPE.LINK))
					page.card.def = n.def >= 0 ? n.def.toString() : '?';
				page.card.scale =  n.type & TYPE.PENDULUM ? n.scale.toString() : '';
			}
			page.show = true;
			page.show_hint = true;
		} else if (n) {
			const card : Card = n instanceof Card ? n : mainGame.get.card(n as string | number);
			page.card.id = card.id;
			page.card.pic = card.pic;
			page.card.name = card.name;
			page.card.description = card.desc;
			page.card.setcode = card.setcode
				.filter(i => i)
				.map(i  => mainGame.get.strings.setcode(i));
			page.card.type = mainGame.get.strings.type(card.type);
			if (card.is_monster()) {
				page.card.attribute = mainGame.get.strings.attribute(card.attribute);
				page.card.race = mainGame.get.strings.race(card.race);
				page.card.lv = card.level.toString();
				page.card.atk = card.atk >= 0 ? card.atk.toString() : '?';
				if (!card.is_link())
					page.card.def = card.def >= 0 ? card.def.toString() : '?';
				page.card.scale =  card.is_pendulum() ? card.scale.toString() : '';
			}
			page.show = true;
			page.show_hint = false;
			mark?.unmark({
				done : async () => {
					await nextTick();
					if (props.desc && props.desc.length)
						mark?.mark(props.desc);
				}
			});
		}
	}, { immediate : true });

	watch(() => props.desc, (n ?: Array<string>) => mark?.unmark({
		done : () => n && n.length ? mark?.mark(n) : true
	}));

	onMounted(() => info.value
		? mark = new Mark(info.value)
		: true
	);
	onUnmounted(() => mark = undefined);
</script>
<style lang = 'scss' scoped>
	$color-sub : rgb(203, 203, 203);
	.info {
		width: var(--width);
		height: var(--height);
		overflow-y: auto;
		overflow-x: hidden;
		border-radius: 4px;
		background: rgba(255, 255, 255, 0.1);
		color: white;
		display: flex;
		flex-direction: column;
		[media = 'mobile'] & {
			font-size: 24px;
		}
		> div, > p {
			margin: 10px;
		}
		> div:first-child {
			position: relative;
			width: calc(100% - 10px);
			display: flex;
			flex-direction: column;
			gap: 10px;
			> div:first-child {
				width: 90%;
				display: flex;
				justify-content: space-between;
				[media = 'mobile'] & {
					aspect-ratio: 2.5 / 1.45;
				}
				[media = 'pc'] & {
					aspect-ratio: 4 / 1.45;
				}
				> div:first-child {
					height: 100%;
					box-shadow: 0 0 10px white;
					background-image: var(--url);
					background-size: cover;
					[media = 'mobile'] & {
						width: 40%;
					}
					[media = 'pc'] & {
						width: 25%;
					}
				}
				> div:last-child {
					height: 100%;
					width: 25%;
					display: flex;
					flex-direction: column;
					gap: 10%;
					[media = 'mobile'] & {
						:deep(.var-button) {
							transform: scale(140%) !important;
						}
					}
				}
			}
			> div:last-child {
				display: flex;
				flex-direction: column;
				color: var(--color);
				> span:first-child {
					font-weight: bold;
					[media = 'mobile'] & {
						font-size: 32px;
					}
					[media = 'pc'] & {
						font-size: 20px;
					}
				}
			}
		}
		> div:nth-child(2) {
			color: #FFA500;
			display: flex;
			flex-direction: column;
		}
		> div:nth-child(3) {
			display: flex;
			flex-wrap: wrap;
			> div {
				min-width: 50%;
				display: flex;
				flex-direction: column;
				> span:first-child {
					color: $color-sub;
				}
			}
		}
		> div:nth-child(4) {
			display: flex;
			flex-direction: column;
			> div {
				display: flex;
				gap: 5px;
			}
		}
		> p {
			color: white;
			white-space: pre-line;
			> span:first-child {
				color: $color-sub;
			}
		}
	}

	.opacity {
		&-enter-active {
			transition: opacity 0.1s ease;
		}

		&-enter-from,
		&-leave-to {
			opacity: 0;
		}

		&-enter-to,
		&-leave-from {
			opacity: 1;
		}
	}
</style>
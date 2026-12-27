<template>
	<div class = 'ygopro3__deck'>
		<transition name = 'opacity'>
			<main v-show = 'page.list'>
				<div>
					<div class = 'input'>
						<Input
							:placeholder = 'mainGame.get.text(I18N_KEYS.DECK_INPUT)'
							variant = 'outlined'
							@enter = 'input.confirm()'
							v-model = 'input.value'
						/>
						<div>
							<Button
								:content = 'mainGame.get.text(I18N_KEYS.CONFIRM)'
								@click = 'input.confirm()'
								:loading = 'input.loading'
							/>
							<Button
								v-show = 'page.yolo'
								:content = 'mainGame.get.text(I18N_KEYS.DECK_INPUT_BY_PIC)'
								@click = 'input.pic()'
								:loading = 'input.loading'
							/>
						</div>
					</div>
					<RecycleScroller
						class = 'deck-list no-scrollbar'
						key-field = 'name'
						:items = 'list.decks'
						:item-size = 'list.size'
					>
						<template v-slot = '{ item, index }'>
							<div class = 'item'>
								<h2
									:class = "{ 'selected' : list.selected === index }"
									@click = 'list.select(index)'
									class = 'pointer'
								>
									{{ item.name }}
								</h2>
							</div>
						</template>
					</RecycleScroller>
				</div>
				<TransitionGroup tag = 'div' name = 'opacity'>
					<div v-if = 'list.selected > -1' key = '0' class = 'deck'>
						<span>
							{{ list.decks[list.selected].name }}
						</span>
						<div>
							<div class = 'card' v-for = 'card in list.decks[list.selected].main'>
								<img :src = 'mainGame.get.card(card).pic'>
							</div>
						</div>
						<div>
							<div class = 'card' v-for = 'card in list.decks[list.selected].extra'>
								<img :src = 'mainGame.get.card(card).pic'>
							</div>
						</div>
						<div>
							<div class = 'card' v-for = 'card in list.decks[list.selected].side'>
								<img :src = 'mainGame.get.card(card).pic'>
							</div>
						</div>
					</div>
				</TransitionGroup>
				<TransitionGroup tag = 'div' name = 'opacity'>
					<Button
						v-if = 'page.button === 0'
						:content = 'mainGame.get.text(I18N_KEYS.DECK_NEW)'
						:loading = 'input.loading'
						@click = 'list.add()'
						key = '0'
					/>
					<Button
						v-if = 'page.button === 1'
						:content = 'mainGame.get.text(I18N_KEYS.DECK_INIT)'
						:loading = 'input.loading'
						@click = 'page.indeck(list.decks[list.selected])'
						key = '2'
					/>
					<Button
						v-if = 'page.button === 1'
						:content = 'mainGame.get.text(I18N_KEYS.DECK_COPY)'
						@click = 'page.copy(list.decks[list.selected])'
						key = '3'
					/>
					<Button
						v-if = 'page.button === 1'
						:content = 'mainGame.get.text(I18N_KEYS.DECK_DEL)'
						@click = 'list.delete()'
						key = '4'
					/>
					<Button
						v-if = 'page.button === 1'
						:content = 'mainGame.get.text(I18N_KEYS.CLOSE)'
						@click = 'list.unselect'
						key = '5'
					/>
					<Button
						:content = 'mainGame.get.text(I18N_KEYS.EXIT)'
						:loading = 'input.loading'
						@click = "emit('exit')"
						key = '6'
					/>
				</TransitionGroup>
			</main>
		</transition>
		<transition name = 'opacity'>
			<DeckPage
				v-if = 'page.deck'
				:this_deck = 'page.deck!'
				@update = 'page.update'
				@copy = 'page.copy'
				@exit = 'page.offdeck'
			/>
		</transition>
		<Cropper
			ref = 'cropper'
			@confirm = 'input.pic_confirm($event)'
		/>
	</div>
</template>
<script setup lang = 'ts'>
	import { computed, reactive, onMounted, useTemplateRef } from 'vue';
	import { RecycleScroller } from 'vue-virtual-scroller';

	import DeckPage from './deck.vue';
	import Button from '@/ui/button.vue';
	import Input from '@/ui/input.vue';
	import dialog from '@/ui/dialog';
	import Cropper from '@/ui/cropper.vue';
	import { toast } from '@/pages/toast/toast';

	import Deck from './deck';
	import recognizer from './recognizer';
	import mainGame from '@/script/game';
	import GLOBAL from '@/script/scale';
	import invoke from '@/script/invoke';
	import * as CONSTANT from '@/script/constant';
	import { file, copy } from '@/script/tauri';
	import { I18N_KEYS } from '@/script/language/i18n';
	import http from '@/script/http';

	interface MD_Deck {
		deck_code : string;
		deck : {
			monsters : Array<string>;
			spells : Array<string>;
			traps : Array<string>;
			extra : Array<string>;
		};
		card_count : number;
		created_at : number;
	};

	interface MD_Card {
		cards : Record<string, {
			konami_id : number;
			password : number;
		}>;
	};

	const cropper = useTemplateRef<InstanceType<typeof Cropper>>('cropper');
	const page = reactive({
		yolo : __YOLO__,
		list : true,
		button : 0,
		deck : undefined as undefined | Deck,
		copy : async (deck : Deck) : Promise<void> => {
			await copy(deck.toYGOMobileDeckURL());
			toast.info(mainGame.get.text(I18N_KEYS.COPY_COMPELETE));
		},
		update : (name : string) : void => {
			if (!page.deck) return;
			page.deck.is_not_new();
			page.deck.set_name(name);
		},
		indeck : async (deck : Deck) : Promise<void> => {
			page.list = false;
			input.clear();
			await mainGame.sleep(200);
			page.deck = deck;
			list.decks.length = 0;
			list.selected = -1;
		},
		offdeck : async () : Promise<void> => {
			if (await dialog({
				title : mainGame.get.text(I18N_KEYS.DECK_EXIT),
			}, mainGame.get.system(CONSTANT.KEYS.SETTING_CHK_EXIT_DECK))) {
				const deck = page.deck;
				page.deck = undefined;
				await mainGame.sleep(200);
				page.list = true;
				await list.load(deck);
			}
		},
	});

	const list = reactive({
		decks : [] as Array<Deck>,
		selected : -1,
		size : computed(() => GLOBAL.SCALE < 0.6 ? 64 : 48),
		select : async (n : number) => {
			if (list.selected === n)
				page.indeck(list.decks[list.selected]);
			else {
				list.selected = -1;
				page.button = -1;
				await mainGame.sleep(200, mainGame.load.pic, [list.decks[n]]);
				list.selected = n;
				page.button = 1;
			}
		},
		unselect : async () => {
			list.selected = -1;
			page.button = -1;
			await mainGame.sleep(200);
			page.button = 0;
		},
		load : async (deck ?: Deck) : Promise<void> => {
			const decks = await invoke.deck.get();
			list.decks = decks;
			if (deck)
				list.selected = decks.findIndex(i => i.name === deck.name);
		},
		add : async () => {
			const deck = new Deck({
				main : [],
				side : [],
				extra : [],
				name : ''
			});
			deck.is_new();
			await page.indeck(deck);
		},
		delete : async () : Promise<void> => {
			if (list.selected > -1 && await dialog({
				title : mainGame.get.text(I18N_KEYS.DECK_DELETE_TITLE),
				message : mainGame.get.text(I18N_KEYS.DECK_DELETE_MESSAGR, list.decks[list.selected].name ?? '')
			}, mainGame.get.system(CONSTANT.KEYS.SETTING_CHK_DELETE_DECK)) && await invoke.deck.del(list.decks[list.selected].name!)) {
				toast.info(mainGame.get.text(I18N_KEYS.DELETE_COMPELETE));
				list.decks.splice(list.selected, 1);
				list.selected = -1;
			}
		},
	});

	const input = reactive({
		loading : false,
		value : '',
		confirm : async function () : Promise<void> {
			let deck : Deck | undefined = undefined;
			try {
				this.loading = true;
				if (this.value) {
					if (this.value.length === 7) {
							const md_deck = await http.get<MD_Deck>(`${CONSTANT.URL.GET_DECK}/deck/${this.value}`);
							const body = JSON.stringify({
								ids : [...new Set(md_deck.deck.monsters
									.concat(md_deck.deck.spells)
									.concat(md_deck.deck.traps)
									.concat(md_deck.deck.extra)
									.map(i => parseInt(i))
								)]
							});
							const codes = await http.post<MD_Card>(
								`${CONSTANT.URL.GET_DECK}/cards/query`,
								body,
								'json'
							);
							deck = new Deck({
								name : this.value,
								main : md_deck.deck.monsters
									.concat(md_deck.deck.spells)
									.concat(md_deck.deck.traps)
									.map(i => codes.cards[i].password),
								extra : md_deck.deck.extra
									.map(i => codes.cards[i].password)
							}, true);
					} else {
						deck = this.value.startsWith(CONSTANT.URL.DECK_SHARE)
							? Deck.fromYGOMobileDeckURL(this.value)
							: Deck.fromYdkString(this.value, true);
						deck.main = deck.main.filter(i => mainGame.cards.has(i));
						deck.extra = deck.extra.filter(i => mainGame.cards.has(i));
						deck.side = deck.side.filter(i => mainGame.cards.has(i));
						deck.is_new();
					}
				}
			} finally {
				page.indeck(deck ?? new Deck({}, true));
				this.loading = false;
				this.clear();
			};
		},
		pic : async function () : Promise<void> {
			const f = await file({
				multiple: false,
				directory: false,
				filters: [{
					name : 'Image',
					extensions : ['png', 'jpeg', 'jpg', 'webp']
				}]
			});
			if (f) {
				this.loading = true;
				await cropper.value?.init(f);
			}
		},
		pic_confirm : async function (f : Blob | null) : Promise<void> {
			if (f) {
				const deck : Deck = await recognizer.on(f);
				await page.indeck(deck);
			}
			this.loading = false;
		},
		clear : function () : void {
			this.value = '';
		}
	});

	onMounted(list.load);
	const emit = defineEmits<{ exit : []; }>();

</script>
<style scoped lang = 'scss'>
	.ygopro3__deck {
		height: 100%;
		width: 100%;
		[media = 'mobile'] & {
			:deep(.var-button) {
				transform: scale(160%);
			}
			:deep(.var-input) {
				transform: scale(140%);
				transform-origin: left center;
			}
		}
		> * {
			top: 50%;
			left: 50%;
			transform: translate(-50%, -50%);
		}
		> main {
			position: relative;
			height: calc(var(--height) * 0.9);
			width: calc(var(--width) * 0.9);
			display: flex;
			color: white;
			> div:first-child {
				width: 40%;
				height: 100%;
				overflow-x: hidden;
				display: flex;
				flex-direction: column;
				[media = 'mobile'] & {
					gap: 40px;
				}
				.input {
					width: 50%;
					height: 100px;
					display: flex;
					flex-direction: column;
					transform: translateY(10px);
					[media = 'mobile'] & {
						gap: 40px;
					}
					[media = 'pc'] & {
						gap: 10px;
					}
					> div {
						width: 100%;
					}
					> div:last-child {
						display: grid;
						grid-template-columns: 1fr 1fr 1fr;
						[media = 'mobile'] & {
							transform: translateX(20%);
						}
						> .var-button:last-child {
							grid-column: 3;
						}
					}
				}
				.deck-list {
					width: 100%;
					overflow-y: auto;
					[media = 'mobile'] & {
						height: calc(100% - 150px);
					}
					[media = 'pc'] & {
						height: calc(100% - 110px);
					}
					.item {
						width: 100%;
						[media = 'mobile'] & {
							height: 64px;
						}
						[media = 'pc'] & {
							height: 48px;
						}
						> h2 {
							width: 100%;
							margin: 0;
							overflow: hidden;
							text-overflow: ellipsis;
							transition: all 0.2s ease;
							white-space: nowrap;
							[media = 'mobile'] & {
								font-size: 24px;
								line-height: 64px;
							}
							[media = 'pc'] & {
								font-size: 18px;
								line-height: 48px;
							}
						}
						.selected {
							text-shadow:
								0 0 5px aqua,
								0 0 10px aqua;
							transform: translateX(10px);
						}
					}
				}
			}
			> div:nth-child(2) {
				width: 60%;
				height: 100%;
				position: relative;
				.deck {
					width: 100%;
					overflow: hidden;
					mask: radial-gradient(circle, white 0%, white 20%, transparent 100%);
					-webkit-mask: radial-gradient(circle, white 0%, white 20%, transparent 100%);
					display: grid;
					height: 100%;
					width: 100%;
					span {
						justify-self: center;
						z-index: 1;
						font-weight: 900;
						font-style: italic;
						[media = 'mobile'] & {
							font-size: 64px;
						}
						[media = 'pc'] & {
							font-size: 48px;
						}
					}
					.card {
						width: 55px;
						aspect-ratio: 1 / 1.45;
						display: inline-block;
						img {
							width: 100%;
							height: 100%;
						}
					}
				}
			}
			> div:last-child {
				position: absolute;
				right: 0;
				bottom: 0;
				display: flex;
				flex-direction: column;
				[media = 'mobile'] & {
					gap: 25px;
				}
				[media = 'pc'] & {
					gap: 5px;
				}
				.var-button {
					width: 90px;
				}
			}
		}
	}
	.move_left {
		&-enter-active,
		&-leave-active {
			transition: transform 0.2s ease;
		}

		&-enter-from,
		&-leave-to {
			transform: translateX(- var(--width));
		}

		&-enter-to,
		&-leave-from {
			transform: translateX(0);
		}
	}
	.opacity {
		&-enter-active,
		&-leave-active {
			transition: opacity 0.2s ease;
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
import { filmUrl } from '@/lib/film';
import { createDensityStyles } from '@/ui/density';
import { useState } from 'react';
import { useLinkPreviews } from '@/lib/linkPreview';
import { Image, Linking, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/ui/ScaledText';
import { fonts, Icon, size as S, useTheme } from '@/ui';
import { GENRE_LABEL, ORIGIN_LABEL, type WatchItem } from '@/lib/types';
import { spacing, controlSize, radius } from '@/ui/tokens';

/** previews: load — запросить данные сайтов, known — показать только уже полученные */
export function LinkCards({ urls, poster, onRemove, outlined, previews }: { outlined?: boolean; previews?: 'load' | 'known'; urls?: string[]; poster?: string; onRemove?: (url: string) => void }) {
  const styles = useStyles();
  const { c } = useTheme();
  const [failed, setFailed] = useState('');
  const [broken, setBroken] = useState('');
  const sites = useLinkPreviews(previews && urls ? urls : [], previews === 'load');
  return urls?.length ? (
    <View style={styles.stack}>
      {urls.map((url) => {
        const parsed = new URL(url);
        const host = parsed.hostname.replace(/^www\./, '');
        const film = host === 'kinopoisk.ru' && /^\/(film|series)\//.test(parsed.pathname);
        const search = host === 'kinopoisk.ru' && parsed.searchParams.has('kp_query');
        const site = previews ? sites.get(url) : null;
        const image = site?.image && site.image !== broken ? site.image : null;
        return (
          <View key={url} style={styles.item}>
          <Pressable accessibilityRole="link" accessibilityLabel={`Открыть ${url}`}
            onPress={() => { setFailed(''); void Linking.openURL(url).catch(() => setFailed(url)); }}
            style={({ pressed }) => [styles.row, { backgroundColor: c.panel, borderColor: c.border }, outlined && styles.outlined, { opacity: pressed ? 0.65 : 1 }]}>
            {poster && poster !== broken ? <Image source={{ uri: poster }} style={styles.poster} onError={() => setBroken(poster)} /> : null}
            {image ? <Image source={{ uri: image }} style={[styles.siteImage, { backgroundColor: c.alt }]} accessibilityIgnoresInvertColors onError={() => setBroken(image)} /> : null}
            <View style={styles.info}>
              <Text numberOfLines={1} style={[styles.host, outlined ? [styles.hostMono, { color: c.muted }] : { color: c.text }]}>{film || search ? 'Кинопоиск' : host}</Text>
              {site ? <Text numberOfLines={2} style={[styles.siteTitle, { color: c.text }]}>{site.title}</Text> : null}
              {site && failed !== url && !site.description ? null : <Text numberOfLines={site ? 2 : 1} style={[styles.path, site && styles.siteText, { color: failed === url ? c.red : c.muted }]}>
                {failed === url ? 'Не удалось открыть' : film ? 'Открыть карточку' : search ? 'Найти по названию' : site ? site.description : previews === 'load' ? 'Открыть сайт' : parsed.pathname + parsed.search}
              </Text>}
            </View>
            <Icon name="link" size={18} color={c.text} />
          </Pressable>
          {onRemove ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Убрать ссылку ${host}`} onPress={() => onRemove(url)} style={styles.remove}>
              <Icon name="close" size={18} color={c.muted} />
            </Pressable>
          ) : null}
          </View>
        );
      })}
    </View>
  ) : null;
}

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Обрезка по границе слова, не длиннее max символов без многоточия. */
function shorten(text: string, max: number) {
  const cut = text.slice(0, max + 1).search(/\s\S*$/);
  return text.slice(0, cut > 0 ? cut : max).replace(/[\s.,;:—-]+$/, '') + '…';
}

/** Фильм в подробностях и в редакторе (editing: без названия и метаданных, постер меньше). */
export function FilmPreview({ item, editing = false }: { item: WatchItem; editing?: boolean }) {
  const styles = useStyles();
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const [failed, setFailed] = useState('');
  const [broken, setBroken] = useState('');
  const [expanded, setExpanded] = useState('');

  const url = filmUrl(item);
  const poster = url && item.poster && item.poster !== broken ? item.poster : undefined;
  const rating = typeof item.rating === 'number' && item.rating > 0 ? item.rating.toFixed(1).replace('.', ',') : '';
  const genres = capitalize(item.genres.map((g) => GENRE_LABEL[g]).filter(Boolean).join(', ').toLowerCase());
  const meta = [item.year, genres].filter(Boolean).join(' · ');
  const origin = item.origin ? capitalize(ORIGIN_LABEL[item.origin]) : '';

  const description = item.description?.trim() ?? '';
  const long = description.length > (editing ? 105 : 225);
  const open = expanded === description;
  const hasHead = !editing || Boolean(url || rating);

  const headStyle = [styles.filmHead, width < 350 && styles.filmNarrow, editing && styles.filmEdit];
  const head = (
    <>
      {poster ? (
        <Image
          source={{ uri: poster }}
          style={editing ? styles.filmPosterEdit : width < 350 ? styles.filmPosterSmall : styles.filmPoster}
          onError={() => setBroken(poster)}
        />
      ) : null}
      <View style={[styles.filmInfo, !editing && styles.filmCaption]}>
        {editing ? null : (
          <>
            <Text style={[styles.filmTitle, { color: c.text }]}>
              {item.watchedAt ? <Text style={{ color: c.success }}>{'✓\u00A0'}</Text> : null}{item.title}
            </Text>
            {meta ? <Text style={[styles.filmMeta, { color: c.muted }]}>{meta}</Text> : null}
            {origin ? <Text style={[styles.filmMeta, { color: c.muted }]}>{origin}</Text> : null}
          </>
        )}
        {rating || url ? (
          <View style={[styles.filmSource, !editing && styles.filmSourceGap]}>
            {rating ? (
              <View style={[styles.filmRating, { borderColor: c.border }]}>
                <Text style={[styles.filmRatingText, { color: c.text }]}>{rating}</Text>
              </View>
            ) : null}
            {url ? (
              <View style={styles.filmLink}>
                <Text style={[styles.filmLinkText, { color: c.text }]}>Кинопоиск</Text>
                <Icon name="link" size={20} strokeWidth={1.9} color={c.text} />
              </View>
            ) : <Text style={[styles.filmLinkText, { color: c.muted }]}>Кинопоиск</Text>}
          </View>
        ) : null}
      </View>
    </>
  );

  return (
    <View>
      {!hasHead ? null : url ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${item.title}. ${meta}. ${rating ? 'Рейтинг ' + rating + '. ' : ''}Открыть на Кинопоиске`}
          onPress={() => { setFailed(''); void Linking.openURL(url).catch(() => setFailed(url)); }}
          style={({ pressed }) => [...headStyle, { opacity: pressed ? 0.65 : 1 }]}
        >
          {head}
        </Pressable>
      ) : (
        <View style={headStyle}>{head}</View>
      )}
      {url && failed === url ? (
        <Text accessibilityLiveRegion="polite" style={[styles.filmMeta, { color: c.red }]}>Не удалось открыть Кинопоиск</Text>
      ) : null}
      {description ? (
        <View style={hasHead ? (editing ? styles.filmAboutEdit : width < 350 ? styles.filmAboutSmall : styles.filmAbout) : null}>
          <Text style={[styles.filmDescription, { color: c.text }]}>
            {long && !open ? shorten(description, editing ? 102 : 219) : description}
          </Text>
          {long ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              onPress={() => setExpanded(open ? '' : description)}
              style={styles.filmMore}
            >
              <Text style={[styles.filmLinkText, { color: c.text }]}>{open ? 'Свернуть' : 'Читать полностью'}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = createDensityStyles(({ px, hit }) => StyleSheet.create({
  stack: { gap: px(spacing[5]), marginTop: px(spacing[6]) },
  item: { flexDirection: 'row', alignItems: 'center' },
  remove: { width: controlSize[44], minHeight: controlSize[44], alignItems: 'center', justifyContent: 'center' },
  row: { flex: 1, minWidth: 0, borderRadius: radius.control, borderWidth: S.border, paddingHorizontal: px(spacing[10]), paddingVertical: px(spacing[6]), minHeight: hit(controlSize[46]), flexDirection: 'row', alignItems: 'center', gap: px(spacing[8]) },
  poster: { width: hit(controlSize[40]), borderRadius: radius.compact, height: hit(controlSize[56]),},
  siteImage: { width: 72, borderRadius: radius.compact, height: 72 },
  siteTitle: { fontFamily: fonts.sans600, fontSize: 16, lineHeight: 22 },
  siteText: { fontSize: 14, lineHeight: 19 },
  info: { flex: 1, minWidth: 0 },
  outlined: { minHeight: px(61), paddingHorizontal: px(spacing[12]) },
  hostMono: { fontFamily: fonts.mono400, fontSize: 10, lineHeight: 14 },
  host: { fontFamily: fonts.sans600, fontSize: 13 },
  path: { fontFamily: fonts.sans400, fontSize: 12 },
  filmHead: { flexDirection: 'row', alignItems: 'center', gap: px(spacing[15]) },
  filmNarrow: { gap: px(spacing[12]) },
  filmEdit: { gap: px(spacing[10]) },
  filmCaption: { paddingTop: px(spacing[3]) },
  filmSourceGap: { marginTop: px(spacing[4]), marginBottom: px(-spacing[6]) },
  filmPoster: { width: px(92), borderRadius: radius.compact, height: px(138),},
  filmPosterSmall: { width: px(80), height: px(120),},
  filmPosterEdit: { width: px(controlSize[48]), height: px(72),},
  filmInfo: { flex: 1, minWidth: 0, justifyContent: 'center' },
  filmTitle: { fontFamily: fonts.sans700, fontSize: 22, lineHeight: 26, letterSpacing: -0.88, marginBottom: px(spacing[5]) },
  filmMeta: { fontFamily: fonts.mono400, fontSize: 11, lineHeight: 16 },
  filmSource: { minHeight: hit(controlSize[44]), flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', alignItems: 'center', columnGap: px(spacing[8]) },
  filmRating: { borderRadius: radius.control, borderWidth: S.border, paddingVertical: px(spacing[2]), paddingHorizontal: px(spacing[6]) },
  filmRatingText: { fontFamily: fonts.mono600, fontSize: 12, lineHeight: 16 },
  filmLink: { flexDirection: 'row', alignItems: 'center' },
  filmLinkText: { fontFamily: fonts.sans500, fontSize: 14, lineHeight: 19 },
  filmAbout: { marginTop: px(spacing[15]) },
  filmAboutSmall: { marginTop: px(spacing[12]) },
  filmAboutEdit: { marginTop: px(spacing[10]) },
  filmDescription: { fontFamily: fonts.sans400, fontSize: 15, lineHeight: 21, letterSpacing: -0.1, ...(Platform.OS === 'web' && { textWrap: 'pretty' }) },
  filmMore: { minHeight: controlSize[44], alignSelf: 'flex-start', justifyContent: 'center' },
}));

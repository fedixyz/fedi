import {
    errorCodes,
    isErrorWithCode,
    saveDocuments,
} from '@react-native-documents/picker'
import RNFS from 'react-native-fs'

import type { SaveFileRequest, SaveFileResult } from '@fedi/common/types'
import { makeLog } from '@fedi/common/utils/log'
import { pathJoin } from '@fedi/common/utils/media'

import i18n from '../localization/i18n'

export const MAX_MINI_APP_SAVE_FILE_BYTES = 10 * 1024 * 1024

let saveInProgress = false
const log = makeLog('native/utils/saveFile')

function getSafeErrorCode(error: unknown): string {
    const code = isErrorWithCode(error) ? error.code : undefined
    return typeof code === 'string' &&
        [
            ...Object.values(errorCodes),
            'OTHER_PRESENTING_ERROR',
            'ENOSPC',
            'EACCES',
            'ENOENT',
            'EIO',
        ].includes(code)
        ? code
        : 'UNKNOWN'
}

// Stop at the limit without allocating a UTF-8 copy of the contents.
function exceedsUtf8ByteLimit(value: string, limit: number): boolean {
    let bytes = 0

    for (let index = 0; index < value.length; index += 1) {
        const codeUnit = value.charCodeAt(index)

        if (codeUnit <= 0x7f) {
            bytes += 1
        } else if (codeUnit <= 0x7ff) {
            bytes += 2
        } else if (
            codeUnit >= 0xd800 &&
            codeUnit <= 0xdbff &&
            index + 1 < value.length
        ) {
            const nextCodeUnit = value.charCodeAt(index + 1)
            if (nextCodeUnit >= 0xdc00 && nextCodeUnit <= 0xdfff) {
                bytes += 4
                index += 1
            } else {
                bytes += 3
            }
        } else {
            bytes += 3
        }

        if (bytes > limit) {
            return true
        }
    }

    return false
}

function isBase64Character(codeUnit: number): boolean {
    return (
        (codeUnit >= 0x41 && codeUnit <= 0x5a) || // A-Z
        (codeUnit >= 0x61 && codeUnit <= 0x7a) || // a-z
        (codeUnit >= 0x30 && codeUnit <= 0x39) || // 0-9
        codeUnit === 0x2b || // +
        codeUnit === 0x2f // /
    )
}

// Returns the decoded size of standard padded base64 (as produced by btoa()
// and FileReader.readAsDataURL), or null when the value is not valid base64.
// A loop rather than a regex: contents can be about 14 MB of text.
function base64DecodedByteLength(value: string): number | null {
    if (value.length % 4 !== 0) {
        return null
    }
    const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0
    for (let index = 0; index < value.length - padding; index += 1) {
        if (!isBase64Character(value.charCodeAt(index))) {
            return null
        }
    }
    return (value.length / 4) * 3 - padding
}

export async function saveFile(
    request: SaveFileRequest,
): Promise<SaveFileResult> {
    if (!request || typeof request !== 'object') {
        throw new Error(i18n.t('errors.save-file-invalid-request'))
    }
    const { filename, mimeType, contents } = request
    const encoding = request.encoding ?? 'utf8'
    if (
        typeof filename !== 'string' ||
        filename.length === 0 ||
        filename === '.' ||
        filename === '..' ||
        /[\\/\0]/.test(filename)
    ) {
        throw new Error(i18n.t('errors.save-file-invalid-filename'))
    }
    if (typeof mimeType !== 'string' || mimeType.length === 0) {
        throw new Error(i18n.t('errors.save-file-invalid-mime-type'))
    }
    if (
        typeof contents !== 'string' ||
        (encoding !== 'utf8' && encoding !== 'base64')
    ) {
        throw new Error(i18n.t('errors.save-file-invalid-contents'))
    }
    // Android's document picker treats zero-byte copies as failures.
    if (contents.length === 0) {
        throw new Error(i18n.t('errors.save-file-empty'))
    }
    if (encoding === 'base64') {
        const decodedBytes = base64DecodedByteLength(contents)
        if (decodedBytes === null) {
            throw new Error(i18n.t('errors.save-file-invalid-contents'))
        }
        if (decodedBytes > MAX_MINI_APP_SAVE_FILE_BYTES) {
            throw new Error(i18n.t('errors.save-file-too-large'))
        }
    } else if (
        exceedsUtf8ByteLimit(contents, MAX_MINI_APP_SAVE_FILE_BYTES)
    ) {
        throw new Error(i18n.t('errors.save-file-too-large'))
    }
    if (saveInProgress) {
        throw new Error(i18n.t('errors.save-file-in-progress'))
    }

    const temporaryDirectory = pathJoin(
        RNFS.TemporaryDirectoryPath,
        `mini-app-save-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    )
    const temporaryPath = pathJoin(temporaryDirectory, filename)
    let sourceUri: string
    try {
        sourceUri = `file://${temporaryPath
            .split('/')
            .map(segment => encodeURIComponent(segment))
            .join('/')}`
    } catch {
        throw new Error(i18n.t('errors.save-file-invalid-filename'))
    }

    saveInProgress = true
    let stage: 'prepare' | 'picker' | 'metadata' = 'prepare'

    try {
        await RNFS.mkdir(temporaryDirectory)
        await RNFS.writeFile(temporaryPath, contents, encoding)
        stage = 'picker'
        const [result] = await saveDocuments({
            sourceUris: [sourceUri],
            mimeType,
            fileName: filename,
            copy: true,
        })
        stage = 'metadata'

        if (result.error) {
            throw new Error(i18n.t('errors.save-file-unconfirmed'))
        }

        return 'saved'
    } catch (error) {
        const code = getSafeErrorCode(error)
        if (code === errorCodes.OPERATION_CANCELED) {
            return 'cancelled'
        }
        log.warn('File save failed', { stage, code })
        if (stage === 'prepare') {
            throw new Error(i18n.t('errors.save-file-prepare-failed'))
        }
        if (
            stage === 'picker' &&
            [
                errorCodes.IN_PROGRESS,
                errorCodes.UNABLE_TO_OPEN_FILE_TYPE,
                errorCodes.NULL_PRESENTER,
                'OTHER_PRESENTING_ERROR',
            ].includes(code)
        ) {
            throw new Error(i18n.t('errors.save-file-picker-unavailable'))
        }
        throw new Error(
            i18n.t(
                stage === 'metadata'
                    ? 'errors.save-file-unconfirmed'
                    : 'errors.save-file-failed',
            ),
        )
    } finally {
        try {
            await RNFS.unlink(temporaryDirectory)
        } catch (error) {
            // The save result is authoritative; temporary-file cleanup is best effort.
            log.warn('Temporary save file cleanup failed', {
                code: getSafeErrorCode(error),
            })
        }
        saveInProgress = false
    }
}

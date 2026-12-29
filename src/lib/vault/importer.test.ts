import { describe, expect, it } from 'vitest'

import { CipherType } from '@/types/vault'
import { detectFormat, parseImport, type ImportFormat } from './importer'

/**
 * The importer had no tests before 2026-11-13. These use files shaped like each app's real
 * export — the cases that matter are the awkward ones: commas and quotes inside passwords,
 * Keeper's missing header row, Zoho's credentials packed into a text column, card rows, and
 * a file imported under the wrong app.
 */

const logins = (format: ImportFormat, csv: string) =>
  parseImport(format, csv).items.filter((i) => i.type === CipherType.Login).map((i) => i.data)

describe('existing importers still work', () => {
  it('LastPass, incl. secure notes and groups', () => {
    const csv = 'url,username,password,totp,extra,name,grouping,fav\n' +
      'https://hdfcbank.com,priya,"pa,ss""word",,,HDFC,Banking,0\n' +
      'http://sn,,,,"locker code 4411",Locker,Home,0\n'
    const r = parseImport('lastpass', csv)
    expect(r.items).toHaveLength(2)
    expect(r.items[0].data.login?.password).toBe('pa,ss"word')
    expect(r.items[1].type).toBe(CipherType.Note)
    expect(r.folders).toEqual(['Banking', 'Home'])
  })

  it('Chrome / Edge / Brave / Opera', () => {
    const [l] = logins('chrome', 'name,url,username,password,note\nzomato.com,https://zomato.com,priya@x.in,Z0m@to!,\n')
    expect(l).toMatchObject({ name: 'zomato.com', login: { username: 'priya@x.in', password: 'Z0m@to!' } })
  })

  it('Bitwarden JSON with folders, TOTP and a card', () => {
    const json = JSON.stringify({
      folders: [{ id: 'f1', name: 'Work' }],
      items: [
        { type: 1, name: 'GitHub', folderId: 'f1', login: { username: 'dev', password: 'x', totp: 'JBSWY3DPEHPK3PXP', uris: [{ uri: 'https://github.com' }] } },
        { type: 3, name: 'Visa', card: { number: '4111111111111111', code: '123' } },
      ],
    })
    const r = parseImport('bitwarden', json)
    expect(r.folders).toEqual(['Work'])
    expect(r.items[0].data.login?.totp).toBe('JBSWY3DPEHPK3PXP')
    expect(r.items[1].type).toBe(CipherType.Card)
  })
})

describe('new sources', () => {
  it('Apple Passwords / iCloud Keychain / Safari — with the one-time-code secret', () => {
    const csv = 'Title,URL,Username,Password,Notes,OTPAuth\n' +
      'Swiggy,https://swiggy.com,+919876543210,"s,w""iggy",,otpauth://totp/Swiggy?secret=JBSWY3DPEHPK3PXP\n'
    const [l] = logins('apple', csv)
    expect(l.name).toBe('Swiggy')
    expect(l.login?.password).toBe('s,w"iggy')
    expect(l.login?.totp).toContain('otpauth://')
    expect(l.login?.uris).toEqual([{ uri: 'https://swiggy.com' }])
  })

  it('Firefox — no name column, so the site becomes the name', () => {
    const csv = '"url","username","password","httpRealm","formActionOrigin","guid","timeCreated","timeLastUsed","timePasswordChanged"\n' +
      '"https://irctc.co.in","priya","Tr@in123",,"https://irctc.co.in","{abc}","1","2","3"\n'
    const [l] = logins('firefox', csv)
    expect(l).toMatchObject({ name: 'https://irctc.co.in', login: { username: 'priya', password: 'Tr@in123' } })
  })

  it('Zoho Vault — username/password read out of SecretData, custom fields kept, folder kept', () => {
    const csv = '"Password Name","Description","Password URL","SecretData","Notes","CustomData","Tags","Classification","Favorite","TOTP","Folder Name"\n' +
      '"Office VPN","Main office","https://vpn.example.in","User Name:priya.s\nPassword:V,pn""2026!","Rotate quarterly","Domain:CORP","","P","0","","Work"\n'
    const r = parseImport('zoho', csv)
    expect(r.items).toHaveLength(1)
    const d = r.items[0].data
    expect(d.name).toBe('Office VPN')
    expect(d.login).toMatchObject({ username: 'priya.s', password: 'V,pn"2026!' })
    expect(d.notes).toContain('Rotate quarterly')
    expect(d.fields).toEqual([{ name: 'domain', value: 'CORP', type: 'text' }])
    expect(r.folders).toEqual(['Work'])
  })

  it('Dashlane credentials.csv — category becomes the folder, otpSecret the TOTP', () => {
    const csv = 'username,username2,username3,title,password,note,url,category,otpSecret\n' +
      'priya,,,Paytm,P@ytm!,,https://paytm.com,Finance,JBSWY3DPEHPK3PXP\n'
    const r = parseImport('dashlane', csv)
    expect(r.items[0].data.login).toMatchObject({ username: 'priya', password: 'P@ytm!', totp: 'JBSWY3DPEHPK3PXP' })
    expect(r.folders).toEqual(['Finance'])
  })

  it('Keeper — no header row, columns by position', () => {
    const csv = 'Banking,ICICI,priya,"ic,ici""pass",https://icicibank.com,branch: Noida\n' +
      'Personal,Netflix,priya@x.in,N3tfl!x,https://netflix.com,\n'
    const r = parseImport('keeper', csv)
    expect(r.items).toHaveLength(2)
    expect(r.items[0].data).toMatchObject({ name: 'ICICI', notes: 'branch: Noida', login: { username: 'priya', password: 'ic,ici"pass' } })
    expect(r.folders).toEqual(['Banking', 'Personal'])
  })

  it('NordPass — logins AND cards', () => {
    const csv = 'name,url,username,password,note,cardholdername,cardnumber,cvc,expirydate,zipcode,folder,full_name,phone_number,email\n' +
      'Amazon,https://amazon.in,priya,Am@z0n,,,,,,,Shopping,,,\n' +
      'HDFC Credit,,,,,PRIYA SHARMA,4111 1111 1111 1111,123,08/28,,Cards,,,\n'
    const r = parseImport('nordpass', csv)
    expect(r.items).toHaveLength(2)
    expect(r.items[0].type).toBe(CipherType.Login)
    expect(r.items[1].type).toBe(CipherType.Card)
    expect(r.items[1].data.card).toMatchObject({ cardholderName: 'PRIYA SHARMA', number: '4111111111111111', code: '123', expMonth: '08', expYear: '2028' })
  })

  it('Proton Pass — email used when there is no username; vault becomes the folder; notes stay notes', () => {
    const csv = 'type,name,url,email,username,password,note,totp,createTime,modifyTime,vault\n' +
      'login,Gmail,https://mail.google.com,priya@gmail.com,,G!mail,,,1,2,Personal\n' +
      'note,Wi-Fi,,,,,"SSID Home / pass 1234",,1,2,Personal\n'
    const r = parseImport('protonpass', csv)
    expect(r.items[0].data.login?.username).toBe('priya@gmail.com')
    expect(r.items[1].type).toBe(CipherType.Note)
    expect(r.folders).toEqual(['Personal'])
  })

  it('KeePass / KeePassXC — "Root/" stripped from the group', () => {
    const csv = '"Group","Title","Username","Password","URL","Notes","TOTP","Icon","Last Modified","Created"\n' +
      '"Root/Banking","SBI","priya","Sb!2026","https://onlinesbi.sbi","","","0","2026-01-01","2025-01-01"\n'
    const r = parseImport('keepass', csv)
    expect(r.items[0].data.name).toBe('SBI')
    expect(r.folders).toEqual(['Banking'])
  })

  it('any CSV — recognises unusual column names', () => {
    const [l] = logins('csv', 'Account,Login Email,Secret,Website\nUPI app,priya@upi,1234-5678,https://upi.example\n')
    expect(l).toMatchObject({ name: 'UPI app', login: { username: 'priya@upi', password: '1234-5678' } })
  })

  it('any CSV — a file with no usable columns says so in plain words', () => {
    expect(() => parseImport('csv', 'foo,bar\n1,2\n')).toThrow(/couldn't find a password, username or notes column/)
  })

  it('empty rows are counted and explained, never silently dropped', () => {
    const r = parseImport('csv', 'name,username,password\nA,a,1\n,,\nB,,\n')
    expect(r.items).toHaveLength(1)
    expect(r.skipped).toBe(1)
  })
})

describe('detectFormat — picking the wrong app is forgiven', () => {
  const cases: [string, ImportFormat][] = [
    ['{"items":[]}', 'bitwarden'],
    ['url,username,password,totp,extra,name,grouping,fav', 'lastpass'],
    ['"Password Name","Description","Password URL","SecretData"', 'zoho'],
    ['"url","username","password","httpRealm","formActionOrigin"', 'firefox'],
    ['username,username2,username3,title,password,note,url,category,otpSecret', 'dashlane'],
    ['type,name,url,email,username,password,note,totp,createTime,modifyTime,vault', 'protonpass'],
    ['name,url,username,password,note,cardholdername,cardnumber,cvc,expirydate', 'nordpass'],
    ['"Group","Title","Username","Password","URL","Notes","TOTP","Icon","Last Modified","Created"', 'keepass'],
    ['Title,URL,Username,Password,Notes,OTPAuth', 'apple'],
    ['Title,Url,Username,Password,OTPAuth,Favorite,Archived,Tags,Notes', '1password'],
    ['name,url,username,password,note', 'chrome'],
    ['Banking,ICICI,priya,secret,https://icicibank.com,notes', 'keeper'],
  ]
  it.each(cases)('%s → %s', (header, expected) => {
    expect(detectFormat(`${header}\n`)).toBe(expected)
  })

  it('an unknown file is not guessed', () => {
    expect(detectFormat('hello world')).toBeNull()
  })
})

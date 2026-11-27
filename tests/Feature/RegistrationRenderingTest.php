<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\RegistrationForm;
use DOMDocument;
use DOMXPath;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class RegistrationRenderingTest extends TestCase
{
    use RefreshDatabase;

    #[DataProvider('textQuestionTypes')]
    public function test_invalid_array_input_returns_a_usable_form(int $typeCode): void
    {
        Http::preventStrayRequests();
        $url = 'https://docs.google.com/forms/d/e/RenderingTest/viewform';
        Http::fake([$url => Http::response('<script>var FB_PUBLIC_LOAD_DATA_ = [null,["Deskripsi",[[123,"Nama",null,'.$typeCode.',[[456,null,1]]]],null,null,null,null,null,null,"Pendaftaran"]];</script>')]);
        RegistrationForm::factory()->create(['form_url' => $url]);

        $this->post('/pendaftaran', ['submission_token' => $this->registrationToken(), 'entry_456' => ['tipe tidak valid'], 'additional_answer' => 'Informasi pribadi'])
            ->assertUnprocessable()
            ->assertSee('Kolom Nama harus berupa teks.')
            ->assertSee('Kirim Pendaftaran')
            ->assertDontSee('Informasi pribadi')
            ->assertSessionMissing('_old_input');

        Http::assertSentCount(1);
    }

    #[TestWith([2, 'radio', 'Pilihan lama'])]
    #[TestWith([4, 'checkbox', ['Pilihan lama']])]
    public function test_choice_groups_associate_the_question_hint_and_error(int $typeCode, string $inputType, string|array $answer): void
    {
        Http::preventStrayRequests();
        $url = 'https://docs.google.com/forms/d/e/RenderingTest/viewform';
        Http::fake([$url => Http::response('<script>var FB_PUBLIC_LOAD_DATA_ = [null,["Deskripsi",[[123,"Minat","Pilih kegiatan",'.$typeCode.',[[456,[["PKD"]],1]]]],null,null,null,null,null,null,"Pendaftaran"]];</script>')]);
        RegistrationForm::factory()->create(['form_url' => $url]);

        $token = $this->registrationToken();
        $response = $this->post('/pendaftaran', ['submission_token' => $token, 'entry_456' => $answer])
            ->assertUnprocessable()
            ->assertSee('Pilihan Minat tidak valid.');

        $document = new DOMDocument;
        $document->loadHTML($response->getContent(), LIBXML_NOERROR | LIBXML_NOWARNING);
        $xpath = new DOMXPath($document);

        $this->assertSame(1, $xpath->query('//fieldset[legend[contains(., "Minat") and contains(., "wajib diisi")]]//input[@type="'.$inputType.'" and @aria-describedby="field_456_hint field_456_error" and @aria-invalid="true"]')->length);
        $this->assertSame('Pilih kegiatan', trim($xpath->evaluate('string(//*[@id="field_456_hint"])')));
        $this->assertSame('Pilihan Minat tidak valid.', trim($xpath->evaluate('string(//*[@id="field_456_error"])')));
        Http::assertSentCount(1);
    }

    #[DataProvider('textQuestionTypes')]
    public function test_valid_answers_are_preserved_and_escaped_when_another_answer_is_missing(int $typeCode): void
    {
        Http::preventStrayRequests();
        $url = 'https://docs.google.com/forms/d/e/RenderingTest/viewform';
        $questions = [
            [123, 'Nama', null, $typeCode, [[456, null, 1]]],
            [124, 'Asal Ranting', null, 0, [[457, null, 1]]],
            [125, 'Minat', null, 4, [[458, [['PKD'], ['Bakti Sosial']], 1]]],
        ];
        $data = [null, ['Deskripsi', $questions, null, null, null, null, null, null, 'Pendaftaran']];
        Http::fake([$url => Http::response('<script>var FB_PUBLIC_LOAD_DATA_ = '.json_encode($data, JSON_THROW_ON_ERROR).';</script>')]);
        RegistrationForm::factory()->create(['form_url' => $url]);
        $input = '<Nama & "Gelar">';
        $token = $this->registrationToken();

        $response = $this->post('/pendaftaran', [
            'submission_token' => $token,
            'entry_456' => $input,
            'entry_458' => ['PKD'],
            'additional_answer' => 'Informasi tambahan di luar formulir',
        ])
            ->assertUnprocessable()
            ->assertHeaderContains('Cache-Control', 'no-store')
            ->assertSee('Kolom Asal Ranting wajib diisi.')
            ->assertSee($input)
            ->assertDontSee($input, false)
            ->assertDontSee('Informasi tambahan di luar formulir')
            ->assertSessionMissing('_old_input')
            ->assertViewHas('submissionToken', $token);

        $document = new DOMDocument;
        $document->loadHTML($response->getContent(), LIBXML_NOERROR | LIBXML_NOWARNING);
        $xpath = new DOMXPath($document);

        $this->assertSame(1, $xpath->query('//input[@name="entry_458[]" and @value="PKD" and @checked]')->length);

        $clearFormUrl = $xpath->evaluate('string(//form//a[normalize-space(.) = "Kosongkan Formulir"]/@href)');
        $this->assertSame(route('pendaftaran.index'), $clearFormUrl);
        $this->get($clearFormUrl)
            ->assertOk()
            ->assertViewHas('answers', [])
            ->assertDontSee($input)
            ->assertDontSee('Kolom Asal Ranting wajib diisi.');

        Http::assertSentCount(1);
    }

    public function test_open_graph_type_is_independent_of_the_last_form_field(): void
    {
        Http::preventStrayRequests();
        $url = 'https://docs.google.com/forms/d/e/RenderingTest/viewform';
        Http::fake([$url => Http::response('<script>var FB_PUBLIC_LOAD_DATA_ = [null,["Deskripsi",[[123,"Minat",null,4,[[456,[["PKD"]],1]]]],null,null,null,null,null,null,"Pendaftaran"]];</script>')]);
        RegistrationForm::factory()->create(['form_url' => $url]);

        $response = $this->get('/pendaftaran')->assertOk();

        $document = new DOMDocument;
        $document->loadHTML($response->getContent(), LIBXML_NOERROR | LIBXML_NOWARNING);
        $meta = (new DOMXPath($document))->query('//meta[@property="og:type"]')->item(0);
        $this->assertSame('website', $meta->getAttribute('content'));
        Http::assertSentCount(1);
    }

    /**
     * @return array<string, array{int}>
     */
    public static function textQuestionTypes(): array
    {
        return [
            'short answer' => [0],
            'paragraph' => [1],
        ];
    }
}

<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Testing\TestResponse;

abstract class TestCase extends BaseTestCase
{
    protected function registrationToken(?TestResponse $response = null): string
    {
        $token = ($response ?? $this->get(route('pendaftaran.index')))->assertOk()->viewData('submissionToken');

        $this->assertIsString($token);

        return $token;
    }
}
